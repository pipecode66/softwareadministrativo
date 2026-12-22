import { createHash, randomUUID } from 'node:crypto';
import type { z } from 'zod';
import { ROLES, type AuthSession, type Role } from '../contracts.js';
import type { Database, SqlConnection } from '../db/types.js';
import { ApiError } from '../errors.js';
import { requireCurrentActor } from '../security/actor.js';
import { correctOrderProducts, createOrderProducts } from '../work/service.js';
import { syncInstallationAfterOrderEdit } from '../installations/service.js';
import { cents, dateOnly, financials, isAdmin, orderDto, type DraftPayload, type OrderInput, type OrderRow, type PaymentRow, type bulkPaymentSchema, type createSchema, type editSchema, type paymentSchema, type paymentCorrectionSchema, type paymentDeletionSchema, type transitionSchema } from './domain.js';

const admins: Role[] = ['ADMINMASTER', 'ADMIN_GENERAL'];
const creators: Role[] = [...admins, 'APOYO_COMERCIAL', 'DISENO'];
const missing = () => new ApiError(404, 'ORDER_NOT_FOUND', 'No encontramos esta orden o no está disponible para tu perfil.');
const conflict = (message: string) => new ApiError(409, 'ORDER_CONFLICT', message);
interface DraftRow {
  payload: DraftPayload;
  created_at: Date | string;
  updated_at: Date | string;
}

function draftDto(row: DraftRow | undefined) {
  return row ? {
    payload: row.payload,
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
  } : null;
}

export async function getOrderDraft(db: Database, auth: AuthSession) {
  if (!creators.includes(auth.user.role)) {
    throw new ApiError(403, 'FORBIDDEN', 'Tu perfil no crea borradores de OT.');
  }
  const row = (await db.query<DraftRow>(`
    SELECT payload,created_at,updated_at FROM order_drafts WHERE created_by=$1
  `, [auth.user.id])).rows[0];
  return { draft: draftDto(row) };
}

export async function saveOrderDraft(db: Database, auth: AuthSession, payload: DraftPayload) {
  return db.transaction(async tx => {
    const actor = await requireCurrentActor(tx, auth, creators);
    const row = (await tx.query<DraftRow>(`
      INSERT INTO order_drafts (created_by,payload) VALUES ($1,$2::jsonb)
      ON CONFLICT (created_by) DO UPDATE SET payload=excluded.payload,updated_at=clock_timestamp()
      RETURNING payload,created_at,updated_at
    `, [actor.id, JSON.stringify(payload)])).rows[0];
    return { draft: draftDto(row) };
  });
}

export async function deleteOrderDraft(db: Database, auth: AuthSession): Promise<void> {
  await db.transaction(async tx => {
    const actor = await requireCurrentActor(tx, auth, creators);
    await tx.query('DELETE FROM order_drafts WHERE created_by=$1', [actor.id]);
  });
}
export function canRead(user: { role: Role; id: string }, row: OrderRow): boolean {
  if (isAdmin(user.role)) return true;
  if (user.role === 'APOYO_COMERCIAL' || user.role === 'INSTALADOR' || user.role === 'ADMIN_INSTALADORES') return false;
  if (user.role === 'DISENO') return row.created_by === user.id || Boolean(row.has_visible_activity);
  if (row.closed_at) return false;
  if (row.has_visible_activity) return true;
  if (user.role === 'IMPRESION') return ['PRINT_ONLY','PRINT_WORKSHOP','IMPRENTA'].includes(row.route) && row.status === 'IN_PRINTING';
  return user.role === 'TALLER' && ((['IMPRENTA', 'PRINT_WORKSHOP', 'WORKSHOP_ONLY'].includes(row.route) && row.status === 'IN_WORKSHOP') || row.status === 'PENDING_INSTALLATION');
}
export function visibility(user: { role: Role; id: string }, params: unknown[]): string {
  if (isAdmin(user.role)) return 'true';
  if (user.role === 'APOYO_COMERCIAL' || user.role === 'INSTALADOR' || user.role === 'ADMIN_INSTALADORES') return 'false';
  if (user.role === 'DISENO') {
    params.push(user.id);
    return `(o.created_by = $${params.length} OR EXISTS (
      SELECT 1 FROM order_activities a WHERE a.order_id=o.id AND a.area='DESIGN'
        AND (a.assigned_user_id IS NULL OR a.assigned_user_id=$${params.length})))`;
  }
  if (user.role === 'IMPRESION') return `o.closed_at IS NULL AND
    ((o.route IN ('PRINT_ONLY','PRINT_WORKSHOP','IMPRENTA') AND o.status='IN_PRINTING')
      OR EXISTS (SELECT 1 FROM order_activities a WHERE a.order_id=o.id AND a.area='PRINTING'))`;
  if (user.role !== 'TALLER') return 'false';
  return `o.closed_at IS NULL AND
    (((o.route IN ('IMPRENTA','PRINT_WORKSHOP','WORKSHOP_ONLY') AND o.status='IN_WORKSHOP')
      OR o.status='PENDING_INSTALLATION')
      OR EXISTS (SELECT 1 FROM order_activities a WHERE a.order_id=o.id AND a.area='WORKSHOP'))`;
}
async function paymentsOf(tx: SqlConnection, id: string) {
  return (await tx.query<PaymentRow>(`SELECT p.*,recorder.name AS recorded_by_name
    FROM payments p LEFT JOIN users recorder ON recorder.id=p.recorded_by
    WHERE p.order_id=$1 ORDER BY p.date,p.recorded_at,p.id`, [id])).rows;
}
async function lockedOrder(tx: SqlConnection, id: string): Promise<OrderRow> {
  const row = (await tx.query<OrderRow>(`SELECT o.*,c.special_payment,
    EXISTS(SELECT 1 FROM order_products p WHERE p.order_id=o.id AND NOT p.is_legacy) AS is_composite
    FROM orders o JOIN clients c ON c.id=o.client_id WHERE o.id = $1 FOR UPDATE OF o`, [id])).rows[0];
  if (!row) throw missing();
  return row;
}
function checkVersion(row: OrderRow, version: number) {
  if (row.version !== version) throw conflict('Otra persona actualizó esta orden. Recarga sus datos antes de continuar.');
}
interface AuditChange { label: string; before?: string | number | boolean | null; after?: string | number | boolean | null; sensitive?: boolean }
interface AuditDetails { summary: string; changes?: AuditChange[] }
async function event(tx: SqlConnection, row: OrderRow, actor: string, action: string, before?: string, details?: AuditDetails) {
  await tx.query(`INSERT INTO order_events
    (id,order_id,actor_id,action,from_status,to_status,details) VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb)`,
  [randomUUID(), row.id, actor, action, before ?? null, row.status, JSON.stringify(details ?? {})]);
}
function editChanges(before: OrderRow, after: OrderRow): AuditChange[] {
  const fields: Array<[keyof OrderRow, string, boolean?]> = [
    ['description','Descripción'], ['value','Valor base',true], ['document_type','Tipo de documento'],
    ['category','Categoría'], ['route','Recorrido'], ['requires_installation','Requiere instalación'],
    ['rete_fuente','RETE FUENTE',true], ['rete_iva','RETE IVA',true], ['ica','ICA',true],
    ['invoice_reference','Referencia de facturación'],
    ['material','Material de impresión'], ['length','Largo de impresión (m)'], ['width','Ancho de impresión (m)'],
    ['status','Estado del trabajo'], ['closed_at','Cierre administrativo'],
  ];
  const changes: AuditChange[] = fields.flatMap(([key,label,sensitive]) => String(before[key] ?? '') === String(after[key] ?? '') ? [] : [{
    label, before: before[key] as string | number | boolean | null, after: after[key] as string | number | boolean | null, sensitive,
  }]);
  if (before.client_id !== after.client_id) changes.push({ label: 'Cliente', before: before.client_id, after: after.client_id });
  return changes;
}
async function productChanges(tx: SqlConnection, orderId: string, products: NonNullable<OrderInput['products']>): Promise<AuditChange[]> {
  const current = (await tx.query<{ id:string; position:number; description:string; quantity:string; unit_value:string; materials:string; activities:string; laser_minutes:number|null }>(`
    SELECT p.id,p.position,p.description,p.quantity,p.unit_value,
      (SELECT max(a.laser_minutes) FROM order_activities a WHERE a.product_id=p.id) AS laser_minutes,
      coalesce((SELECT string_agg(m.material || ' ' || m.length::float8::text || '×' || m.width::float8::text || ' m','; ' ORDER BY m.position)
        FROM order_product_materials m WHERE m.product_id=p.id),'') AS materials,
      coalesce((SELECT string_agg(a.area || coalesce(' (' || a.printing_type || ')','') || coalesce(' [' || a.assigned_user_id::text || ']',''),' → ' ORDER BY a.position)
        FROM order_activities a WHERE a.product_id=p.id),'') AS activities
    FROM order_products p WHERE p.order_id=$1 ORDER BY p.position
  `,[orderId])).rows;
  const changes: AuditChange[]=[];
  if(current.length!==products.length) changes.push({label:'Cantidad de productos',before:current.length,after:products.length});
  products.forEach((product,index)=>{
    const old=product.id ? current.find(item=>item.id===product.id) : products.some(item=>item.id) ? undefined : current[index],prefix=`Producto ${index+1}`;
    if(!old){changes.push({label:prefix,after:`Producto agregado: ${product.description}`});return;}
    if(old.description!==product.description) changes.push({label:`${prefix} · Descripción`,before:old.description,after:product.description});
    if(Number(old.quantity)!==product.quantity) changes.push({label:`${prefix} · Cantidad`,before:Number(old.quantity),after:product.quantity});
    if(Number(old.unit_value)!==product.unitValue) changes.push({label:`${prefix} · Valor unitario`,before:Number(old.unit_value),after:product.unitValue,sensitive:true});
    const materials=product.materials.map(item=>`${item.material} ${item.length}×${item.width} m`).join('; ');
    if(old.materials!==materials) changes.push({label:`${prefix} · Materiales`,before:old.materials||'Sin materiales',after:materials||'Sin materiales'});
    const activities=product.activities.map(item=>`${item.area}${item.area==='PRINTING'?` (${item.printingType??'PRINT'})`:''}${item.assignedUserId?` [${item.assignedUserId}]`:''}`).join(' → ');
    if(old.activities!==activities) changes.push({label:`${prefix} · Áreas y responsables`,before:old.activities||'Sin actividades',after:activities||'Sin actividades'});
    const laser=product.activities.find(item=>item.area==='PRINTING'&&item.printingType==='LASER');
    if(laser?.laserMinutes!==undefined && laser.laserMinutes!==old.laser_minutes) changes.push({label:`${prefix} · Minutos Corte Láser`,before:old.laser_minutes,after:laser.laserMinutes});
  });
  current.forEach((old,index)=>{
    const retained=products.some(product=>product.id) ? products.some(product=>product.id===old.id) : index<products.length;
    if(!retained) changes.push({label:`Producto retirado · ${old.position}`,before:`${old.description}; ${old.materials||'Sin materiales'}; ${old.activities||'Sin actividades'}`,after:'Retirado de la OT'});
  });
  return changes;
}
function inputParams(input: OrderInput): unknown[] {
  return [input.clientId, input.description, input.value, input.documentType, input.category, input.route, input.requiresInstallation,
    input.printing?.material ?? null, input.printing?.length ?? null, input.printing?.width ?? null, input.reteFuente, input.reteIva, input.ica];
}
async function checkClient(tx: SqlConnection, id: string, documentType?: string, currentClientId?: string) {
  const client = (await tx.query<{ identification:string; special_payment:boolean }>(
    `SELECT identification,special_payment FROM clients WHERE id = $1 AND (id=$2 OR (to_jsonb(clients)->>'deleted_at') IS NULL)`, [id,currentClientId ?? null])).rows[0];
  if (!client) throw new ApiError(400, 'CLIENT_NOT_FOUND', 'Selecciona un cliente registrado.', 'clientId');
  if (documentType === 'FACT' && !client.identification.trim()) throw new ApiError(400, 'CLIENT_IDENTIFICATION_REQUIRED', 'El cliente de una FACT necesita identificación.', 'clientId');
  return client;
}
function normalizedInput(input: OrderInput, existing?: OrderRow): OrderInput {
  const automatic = input.value > 524000 && input.documentType === 'FACT' && (!existing || existing.financial_rule === 'NEW');
  const auto = (rate: number) => automatic ? Math.round(input.value * rate * 100) / 100 : 0;
  const keepLegacy = existing?.financial_rule === 'LEGACY' && input.documentType === 'FACT';
  const firstMaterial = input.products?.flatMap(product => product.materials)[0];
  const retention = (provided: number | undefined, column: 'rete_fuente' | 'rete_iva' | 'ica', rate: number) =>
    existing ? provided ?? (keepLegacy ? Number(existing[column]) : auto(rate)) : auto(rate);
  return { ...input,
    invoiceReference: input.documentType === 'FACT'
      ? input.invoiceReference === undefined ? existing?.invoice_reference ?? null : input.invoiceReference?.trim() || null
      : null,
    printing: input.products && ['PRINT_ONLY','PRINT_WORKSHOP'].includes(input.route) && firstMaterial
      ? { material: firstMaterial.material, length: firstMaterial.length, width: firstMaterial.width } : input.printing,
    reteFuente: retention(input.reteFuente, 'rete_fuente', 0.04),
    reteIva: retention(input.reteIva, 'rete_iva', 0.0285),
    ica: retention(input.ica, 'ica', 0.007),
  };
}

export async function createOrder(db: Database, auth: AuthSession, input: z.infer<typeof createSchema>) {
  if (input.products?.some(product => product.id || product.activities.some(activity => activity.laserMinutes !== undefined))) {
    throw new ApiError(400, 'EDIT_ONLY_FIELDS', 'La identidad de productos y los minutos corregidos solo corresponden a Editar OT.');
  }
  return db.transaction(async tx => {
    const actor = await requireCurrentActor(tx, auth, creators);
    const normalized = normalizedInput(input);
    const fingerprint = createHash('sha256').update(JSON.stringify({ fields: inputParams(normalized), products: input.products ?? null, initialPayment: input.initialPayment ?? null })).digest('hex');
    const previous = (await tx.query<OrderRow>('SELECT o.*,c.special_payment FROM orders o JOIN clients c ON c.id=o.client_id WHERE o.created_by = $1 AND o.creation_key = $2', [actor.id, input.requestId])).rows[0];
    if (previous) {
      if (previous.creation_fingerprint !== fingerprint) throw conflict('Este identificador de solicitud ya se utilizó con otros datos.');
      await tx.query('DELETE FROM order_drafts WHERE created_by=$1', [actor.id]);
      return { order: orderDto(previous, await paymentsOf(tx, previous.id), actor.role), replayed: true };
    }
    const client = await checkClient(tx, input.clientId, input.documentType);
    if (!client.special_payment && normalized.value > 0 && !input.initialPayment) {
      throw new ApiError(400, 'INITIAL_PAYMENT_REQUIRED', 'Indica un abono inicial para este cliente.', 'initialPayment');
    }
    if (input.initialPayment && input.initialPayment.date !== dateOnly()) throw new ApiError(400, 'INITIAL_PAYMENT_DATE', 'El abono inicial debe registrarse con la fecha de hoy.', 'initialPayment.date');
    const total = financials({ value:String(normalized.value), document_type:normalized.documentType,
      rete_fuente:String(normalized.reteFuente), rete_iva:String(normalized.reteIva), ica:String(normalized.ica), financial_rule:'NEW' }, []);
    if (total.collectible < 0) throw new ApiError(400, 'INVALID_COLLECTIBLE', 'El total a cobrar no puede ser negativo.', 'value');
    if (input.initialPayment && cents(input.initialPayment.amount) > cents(total.collectible)) throw conflict('El abono inicial supera el total a cobrar.');
    const row = (await tx.query<OrderRow>(`
      INSERT INTO orders (client_id,description,value,document_type,category,route,requires_installation,
        material,length,width,rete_fuente,rete_iva,ica,id,created_by,status,creation_key,creation_fingerprint,financial_rule)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,'NEW') RETURNING *
    `, [...inputParams(normalized), randomUUID(), actor.id, input.products ? 'IN_PRODUCTION' : 'NEW', input.requestId, fingerprint])).rows[0];
    if (input.products) await createOrderProducts(tx, row.id, input.products, { id: actor.id, role: actor.role });
    else {
      const productId = randomUUID();
      await tx.query(`INSERT INTO order_products (id,order_id,position,description,quantity,unit_value,is_legacy)
        VALUES ($1,$2,1,$3,1,$4,true)`, [productId,row.id,row.description,row.value]);
      if (row.material) await tx.query(`INSERT INTO order_product_materials
        (id,order_id,product_id,position,material,length,width)
        VALUES ($1,$2,$3,1,$4,$5,$6)`, [randomUUID(),row.id,productId,row.material,row.length,row.width]);
    }
    await event(tx, row, actor.id, 'create', undefined, { summary: 'Creó la orden de trabajo.' });
    if (input.initialPayment) {
      await tx.query('INSERT INTO payments (id,order_id,date,amount,method,recorded_by,request_key) VALUES ($1,$2,$3,$4,$5,$6,$7)',
        [randomUUID(),row.id,input.initialPayment.date,input.initialPayment.amount,input.initialPayment.method,actor.id,randomUUID()]);
      await event(tx,row,actor.id,'payment',row.status,{ summary:'Registró el abono inicial.', changes:[
        { label:'Valor recibido', after:input.initialPayment.amount, sensitive:true }, { label:'Medio', after:input.initialPayment.method, sensitive:true },
      ] });
    }
    await tx.query('DELETE FROM order_drafts WHERE created_by=$1', [actor.id]);
    return { order: orderDto({ ...row, special_payment: client.special_payment, is_composite: Boolean(input.products) }, await paymentsOf(tx,row.id), actor.role), replayed: false };
  });
}

export async function editOrder(db: Database, auth: AuthSession, id: string, input: z.infer<typeof editSchema>) {
  return db.transaction(async tx => {
    const actor = await requireCurrentActor(tx, auth, admins);
    const row = await lockedOrder(tx, id);
    if (row.version !== input.expectedVersion) {
      throw new ApiError(409, 'ORDER_EDIT_RETRY', 'La orden recibió otro cambio durante el guardado. Intenta guardar nuevamente.');
    }
    const completedOrderEdit = ['COMPLETED','PENDING_INSTALLATION','INSTALLED'].includes(row.status);
    const existingComposite = (await tx.query<{ composite: boolean }>(
      'SELECT coalesce(bool_or(NOT is_legacy),false) AS composite FROM order_products WHERE order_id=$1', [id])).rows[0]?.composite;
    if (existingComposite && !input.products) throw new ApiError(400, 'PRODUCTS_REQUIRED', 'Incluye los productos de esta orden en la edición.', 'products');
    if (row.status === 'IN_PRODUCTION' && !input.products) throw conflict('La orden compuesta requiere productos para editarse.');
    if (input.initialPayment) throw new ApiError(400, 'INITIAL_PAYMENT_EDIT', 'Los abonos se registran en pagos, no en edición de OT.', 'initialPayment');
    const workChanges = input.products ? await productChanges(tx,id,input.products) : [];
    const client = await checkClient(tx, input.clientId, input.documentType, row.client_id);
    const payments = await paymentsOf(tx, id);
    const normalized = normalizedInput(input, row);
    const money = financials({ value: String(normalized.value), document_type: normalized.documentType,
      rete_fuente: String(normalized.reteFuente), rete_iva: String(normalized.reteIva), ica: String(normalized.ica), financial_rule: row.financial_rule }, payments);
    if (money.collectible < 0) throw new ApiError(400, 'INVALID_COLLECTIBLE', 'El total a cobrar no puede ser negativo.', 'value');
    if (money.balance < 0) throw conflict('El total cobrable no puede ser inferior a los abonos registrados.');
    const work = input.products ? await correctOrderProducts(tx, id, input.products, normalized.value) : null;
    const productionReopened = completedOrderEdit && Boolean(work?.added);
    const installationAdded = completedOrderEdit && normalized.requiresInstallation && !row.requires_installation;
    const reopened = productionReopened || installationAdded;
    let targetStatus = productionReopened ? 'IN_PRODUCTION' : installationAdded ? 'PENDING_INSTALLATION'
      : input.products && ['NEW','PENDING_ADMIN_REVIEW'].includes(row.status) ? 'IN_PRODUCTION' : row.status;
    if (work && targetStatus === 'IN_PRODUCTION' && work.pending === 0) targetStatus = normalized.requiresInstallation ? 'PENDING_INSTALLATION' : 'COMPLETED';
    if (!reopened && ['COMPLETED','PENDING_INSTALLATION','INSTALLED'].includes(row.status)) {
      if (normalized.requiresInstallation && row.status === 'COMPLETED' && !row.closed_at) targetStatus = 'PENDING_INSTALLATION';
      else if (!normalized.requiresInstallation && row.status !== 'COMPLETED') targetStatus = 'COMPLETED';
    }
    const updated = (await tx.query<OrderRow>(`
      UPDATE orders SET client_id=$1,description=$2,value=$3,document_type=$4,category=$5,route=$6,requires_installation=$7,
        material=$8,length=$9,width=$10,rete_fuente=$11,rete_iva=$12,ica=$13,
        status=$15,certificate_rete_fuente=CASE WHEN rete_fuente=$11 THEN certificate_rete_fuente ELSE false END,
        certificate_rete_iva=CASE WHEN rete_iva=$12 THEN certificate_rete_iva ELSE false END,
        certificate_ica=CASE WHEN ica=$13 THEN certificate_ica ELSE false END,
        ready_for_installation_at=CASE WHEN $16 OR $15::varchar<>'PENDING_INSTALLATION' THEN NULL ELSE ready_for_installation_at END,
        installed_at=CASE WHEN $16 OR $15::varchar<>'INSTALLED' THEN NULL ELSE installed_at END, invoice_reference=$17,
        installation_note=CASE WHEN $16 OR $15::varchar<>'INSTALLED' THEN NULL ELSE installation_note END,
        closed_at=CASE WHEN $16 THEN NULL ELSE closed_at END,
        updated_at=clock_timestamp(),version=version+1
      WHERE id=$14 RETURNING *`, [...inputParams(normalized), id, targetStatus, reopened, normalized.invoiceReference ?? null])).rows[0];
    if (!input.products) {
      const legacy = (await tx.query<{ id: string }>('SELECT id FROM order_products WHERE order_id=$1 AND is_legacy=true', [id])).rows[0];
      if (legacy) {
        await tx.query(`UPDATE order_products SET description=$2,unit_value=$3,updated_at=clock_timestamp()
          WHERE id=$1`, [legacy.id, normalized.description, normalized.value]);
        {
          await tx.query('DELETE FROM order_product_materials WHERE product_id=$1', [legacy.id]);
          if (normalized.printing) await tx.query(`INSERT INTO order_product_materials
            (id,order_id,product_id,position,material,length,width,consumed_at) VALUES ($1,$2,$3,1,$4,$5,$6,$7)`,
          [randomUUID(),id,legacy.id,normalized.printing.material,normalized.printing.length,normalized.printing.width,row.printing_completed_at]);
        }
      }
    }
    await syncInstallationAfterOrderEdit(tx, actor, id, row.status, updated.status);
    await event(tx, updated, actor.id, 'edit', row.status, {
      summary: 'Editó la orden de trabajo.', changes: [...editChanges(row, updated),...workChanges],
    });
    return orderDto({ ...updated, special_payment: client.special_payment, is_composite: Boolean(input.products) || existingComposite }, payments, actor.role);
  });
}

export async function correctPayment(db: Database, auth: AuthSession, orderId: string, paymentId: string, input: z.infer<typeof paymentCorrectionSchema>) {
  return db.transaction(async tx => {
    const actor = await requireCurrentActor(tx, auth, admins);
    const row = await lockedOrder(tx, orderId);
    const payments = await paymentsOf(tx, orderId);
    const before = payments.find(payment => payment.id === paymentId);
    if (!before) throw new ApiError(404, 'PAYMENT_NOT_FOUND', 'No encontramos este pago dentro de la OT.');
    const oldDate = typeof before.date === 'string' ? before.date.slice(0,10) : before.date.toISOString().slice(0,10);
    if (oldDate === input.date && cents(before.amount) === cents(input.amount) && before.method === input.method) return orderDto(row, payments, actor.role);
    checkVersion(row, input.expectedVersion);
    if (input.date < dateOnly(row.created_at) || input.date > dateOnly()) throw new ApiError(400, 'PAYMENT_DATE', 'La fecha del pago debe estar entre la creación de la OT y hoy.', 'date');
    const corrected = payments.map(payment => payment.id === paymentId ? { ...payment, date: input.date, amount: String(input.amount), method: input.method } : payment);
    if (financials(row, corrected).balance < 0) throw conflict('La corrección haría que los pagos superen el total de la OT. Corrige el importe.');
    await tx.query('UPDATE payments SET date=$2,amount=$3,method=$4 WHERE id=$1 AND order_id=$5', [paymentId,input.date,input.amount,input.method,orderId]);
    if (before.bulk_batch_id) await tx.query(`UPDATE bulk_payment_batches SET amount=(
      SELECT sum(amount) FROM payments WHERE bulk_batch_id=$1) WHERE id=$1`, [before.bulk_batch_id]);
    const updated = (await tx.query<OrderRow>('UPDATE orders SET updated_at=clock_timestamp(),version=version+1 WHERE id=$1 RETURNING *', [orderId])).rows[0];
    await event(tx, updated, actor.id, 'paymentCorrection', row.status, { summary: 'Corrigió un pago de la OT.', changes: [
      { label:'Pago corregido', after:paymentId, sensitive:true },
      ...(oldDate !== input.date ? [{ label:'Fecha del pago', before:oldDate, after:input.date, sensitive:true }] : []),
      ...(cents(before.amount) !== cents(input.amount) ? [{ label:'Valor recibido', before:Number(before.amount), after:input.amount, sensitive:true }] : []),
      ...(before.method !== input.method ? [{ label:'Medio de pago', before:before.method, after:input.method, sensitive:true }] : []),
    ] });
    return orderDto({ ...updated, special_payment:row.special_payment }, await paymentsOf(tx, orderId), actor.role);
  });
}

export async function deletePayment(db: Database, auth: AuthSession, orderId: string, paymentId: string, input: z.infer<typeof paymentDeletionSchema>) {
  return db.transaction(async tx => {
    const actor = await requireCurrentActor(tx, auth, admins);
    const row = await lockedOrder(tx, orderId);
    const payments = await paymentsOf(tx, orderId);
    const before = payments.find(payment => payment.id === paymentId);
    if (!before) {
      const replay = await tx.query(`SELECT id FROM order_events WHERE order_id=$1 AND actor_id=$2
        AND action='paymentDeletion' AND details->'changes' @> $3::jsonb LIMIT 1`,
      [orderId,actor.id,JSON.stringify([{label:'Pago eliminado',before:paymentId}])]);
      if (replay.rows.length) return orderDto(row, payments, actor.role);
      throw new ApiError(404, 'PAYMENT_NOT_FOUND', 'No encontramos este pago dentro de la OT.');
    }
    checkVersion(row, input.expectedVersion);
    await tx.query('DELETE FROM payments WHERE id=$1 AND order_id=$2', [paymentId,orderId]);
    if (before.bulk_batch_id) {
      // Keep an empty batch as an idempotency reservation. Its positive historical
      // amount is not a receivable or income; reports use only existing payments.
      await tx.query(`UPDATE bulk_payment_batches SET amount=(
        SELECT sum(amount) FROM payments WHERE bulk_batch_id=$1)
        WHERE id=$1 AND EXISTS(SELECT 1 FROM payments WHERE bulk_batch_id=$1)`, [before.bulk_batch_id]);
    }
    const updated = (await tx.query<OrderRow>('UPDATE orders SET updated_at=clock_timestamp(),version=version+1 WHERE id=$1 RETURNING *', [orderId])).rows[0];
    const oldDate = typeof before.date === 'string' ? before.date.slice(0,10) : before.date.toISOString().slice(0,10);
    await event(tx, updated, actor.id, 'paymentDeletion', row.status, { summary:'Eliminó un abono de la OT.', changes:[
      {label:'Pago eliminado',before:paymentId,sensitive:true},
      {label:'Valor recibido eliminado',before:Number(before.amount),sensitive:true},
      {label:'Fecha del pago eliminado',before:oldDate,sensitive:true},
      {label:'Medio del pago eliminado',before:before.method,sensitive:true},
      {label:'Registrado originalmente por',before:before.recorded_by,sensitive:true},
      {label:'Solicitud del pago eliminado',before:before.request_key,sensitive:true},
      ...(before.bulk_batch_id ? [{label:'Lote multiabono',before:before.bulk_batch_id,sensitive:true}] : []),
    ] });
    return orderDto({ ...updated,special_payment:row.special_payment,is_composite:row.is_composite },
      payments.filter(payment => payment.id !== paymentId),actor.role);
  });
}

export async function recordPayment(db: Database, auth: AuthSession, id: string, input: z.infer<typeof paymentSchema>) {
  return db.transaction(async tx => {
    const actor = await requireCurrentActor(tx, auth, admins);
    const row = await lockedOrder(tx, id);
    const payments = await paymentsOf(tx, id);
    const previous = payments.find(p => p.request_key === input.requestId);
    if (previous) {
      const previousDate = typeof previous.date === 'string' ? previous.date.slice(0,10) : previous.date.toISOString().slice(0,10);
      if (cents(previous.amount) !== cents(input.amount) || previousDate !== input.date || previous.method !== input.method || previous.recorded_by !== actor.id) throw conflict('Este identificador de abono ya se utilizó con otros datos.');
      return { order: orderDto(row, payments, actor.role), replayed: true };
    }
    const deleted = await tx.query(`SELECT id FROM order_events WHERE order_id=$1 AND action='paymentDeletion'
      AND details->'changes' @> $2::jsonb LIMIT 1`,
    [id,JSON.stringify([{label:'Solicitud del pago eliminado',before:input.requestId}])]);
    if (deleted.rows.length) throw conflict('Este abono fue eliminado. Registra un abono nuevo si corresponde; el reenvío anterior no se aplicó.');
    if (input.date < dateOnly(row.created_at) || input.date > dateOnly()) throw new ApiError(400, 'PAYMENT_DATE', 'La fecha del abono debe estar entre la creación de la OT y hoy.', 'date');
    if (cents(input.amount) > cents(financials(row, payments).balance)) throw conflict('El abono supera el saldo actual de la orden.');
    await tx.query('INSERT INTO payments (id,order_id,date,amount,method,recorded_by,request_key) VALUES ($1,$2,$3,$4,$5,$6,$7)', [randomUUID(), id, input.date, input.amount, input.method, actor.id, input.requestId]);
    const updated = (await tx.query<OrderRow>('UPDATE orders SET updated_at=clock_timestamp(),version=version+1 WHERE id=$1 RETURNING *', [id])).rows[0];
    await event(tx, updated, actor.id, 'payment', row.status, { summary:'Registró un pago.', changes:[
      { label:'Valor recibido', after:input.amount, sensitive:true }, { label:'Medio', after:input.method, sensitive:true },
      { label:'Fecha del pago', after:input.date, sensitive:true },
    ] });
    return { order: orderDto({ ...updated, special_payment: row.special_payment }, await paymentsOf(tx, id), actor.role), replayed: false };
  });
}

export async function allocateBulkPayment(db: Database, auth: AuthSession, input: z.infer<typeof bulkPaymentSchema>) {
  return db.transaction(async tx => {
    const actor = await requireCurrentActor(tx,auth,admins);
    const fingerprint = createHash('sha256').update(JSON.stringify({
      clientId:input.clientId, ids:[...input.selectedOrderIds].sort(),
      date:input.date, amount:input.amount, method:input.method,
    })).digest('hex');
    const previous = (await tx.query<{id:string;fingerprint:string;amount:string}>(
      'SELECT id,fingerprint,amount FROM bulk_payment_batches WHERE created_by=$1 AND request_key=$2',
      [actor.id,input.requestId])).rows[0];
    if (previous) {
      if (previous.fingerprint !== fingerprint) throw conflict('Este identificador de pago grupal ya se utilizó con otros datos.');
      const saved = (await tx.query<{order_id:string;amount:string}>(
        'SELECT order_id,amount FROM payments WHERE bulk_batch_id=$1 ORDER BY amount,order_id',[previous.id])).rows;
      return { batchId:previous.id, clientId:input.clientId, amount:saved.reduce((sum,item)=>sum+cents(item.amount),0)/100,
        allocations:saved.map(item => ({orderId:item.order_id,amount:Number(item.amount)})), remaining:0, replayed:true };
    }
    if (input.date > dateOnly()) throw new ApiError(400,'PAYMENT_DATE','La fecha del pago no puede ser futura.','date');
    const rows = (await tx.query<OrderRow>(`
      SELECT o.*,c.special_payment FROM orders o JOIN clients c ON c.id=o.client_id
      WHERE o.id=ANY($1::uuid[]) AND o.client_id=$2 ORDER BY o.id FOR UPDATE OF o
    `,[input.selectedOrderIds,input.clientId])).rows;
    if (rows.length !== input.selectedOrderIds.length) throw new ApiError(400,'INVALID_ORDER_SELECTION','Selecciona solo órdenes del cliente indicado.','selectedOrderIds');
    const withBalance = [] as {row:OrderRow;balanceCents:number}[];
    for (const row of rows) {
      if (input.date < dateOnly(row.created_at)) throw new ApiError(400,'PAYMENT_DATE','La fecha es anterior a la creación de una OT seleccionada.','date');
      const balanceCents = cents(financials(row,await paymentsOf(tx,row.id)).balance);
      if (balanceCents <= 0) throw conflict(`La OT #${row.number} ya está pagada.`);
      withBalance.push({row,balanceCents});
    }
    const due = withBalance.reduce((sum,item) => sum+item.balanceCents,0);
    let remaining = cents(input.amount);
    if (remaining > due) throw conflict('El pago supera el saldo de las órdenes seleccionadas.');
    const batchId = randomUUID();
    await tx.query(`INSERT INTO bulk_payment_batches (id,client_id,created_by,request_key,fingerprint,date,amount,method)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,[batchId,input.clientId,actor.id,input.requestId,fingerprint,input.date,input.amount,input.method]);
    withBalance.sort((a,b) => a.balanceCents-b.balanceCents || a.row.number-b.row.number || a.row.id.localeCompare(b.row.id));
    const allocations: {orderId:string;amount:number}[] = [];
    for (const {row,balanceCents} of withBalance) {
      if (remaining <= 0) break;
      const allocated = Math.min(remaining,balanceCents);
      await tx.query(`INSERT INTO payments (id,order_id,date,amount,method,recorded_by,request_key,bulk_batch_id)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,[randomUUID(),row.id,input.date,allocated/100,input.method,actor.id,randomUUID(),batchId]);
      const updated = (await tx.query<OrderRow>('UPDATE orders SET updated_at=clock_timestamp(),version=version+1 WHERE id=$1 RETURNING *',[row.id])).rows[0];
      await event(tx,updated,actor.id,'payment',row.status,{ summary:'Aplicó un multiabono a la OT.', changes:[
        { label:'Valor aplicado', after:allocated/100, sensitive:true }, { label:'Medio', after:input.method, sensitive:true },
      ] });
      allocations.push({orderId:row.id,amount:allocated/100});
      remaining -= allocated;
    }
    return {batchId,clientId:input.clientId,amount:input.amount,allocations,remaining:remaining/100,replayed:false};
  });
}

export async function transitionOrder(db: Database, auth: AuthSession, id: string, input: z.infer<typeof transitionSchema>) {
  return db.transaction(async tx => {
    const actor = await requireCurrentActor(tx, auth, ROLES);
    const row = await lockedOrder(tx, id);
    if (!canRead(actor, row)) throw missing();
    checkVersion(row, input.expectedVersion);
    if (row.closed_at) throw conflict('La orden ya está cerrada administrativamente.');
    const admin = isAdmin(actor.role);
    const requireRole = (...roles: Role[]) => { if (!admin && !roles.includes(actor.role)) throw new ApiError(403, 'FORBIDDEN', 'Tu perfil no puede ejecutar esta acción.'); };
    const requireStatus = (...valid: OrderRow['status'][]) => { if (!valid.includes(row.status)) throw conflict('El estado actual de la orden no permite esta acción.'); };
    const now = new Date().toISOString();
    const next = { ...row };
    switch (input.action) {
      case 'send':
        requireRole(); requireStatus('NEW','PENDING_ADMIN_REVIEW');
        next.status = row.route === 'WORKSHOP_ONLY' ? 'IN_WORKSHOP' : row.route === 'EXTERNO' ? 'IN_EXTERNAL' : 'IN_PRINTING'; break;
      case 'finishPrinting':
        if (actor.role !== 'IMPRESION') throw new ApiError(403, 'FORBIDDEN', 'Solo Impresión puede finalizar esta fase.');
        requireStatus('IN_PRINTING');
        if (!input.receivedByWorkshop?.trim()) throw new ApiError(400, 'PRINTING_HANDOFF_REQUIRED',
          'Por favor, digitar quien recibe en taller.', 'receivedByWorkshop');
        next.printing_completed_at = now;
        next.printing_received_by_workshop = input.receivedByWorkshop.trim();
        next.status = row.route === 'PRINT_WORKSHOP' ? 'IN_WORKSHOP' : row.requires_installation ? 'PENDING_INSTALLATION' : 'COMPLETED'; break;
      case 'finishExternal':
        requireRole(); requireStatus('IN_EXTERNAL');
        next.status = row.requires_installation ? 'PENDING_INSTALLATION' : 'COMPLETED'; break;
      case 'startWorkshop':
        if (actor.role !== 'TALLER') throw new ApiError(403, 'FORBIDDEN', 'Solo Taller puede iniciar esta fase.');
        requireStatus('IN_WORKSHOP');
        if (row.workshop_started_at) throw conflict('El trabajo ya fue iniciado en Taller.');
        next.workshop_started_at = now; break;
      case 'finishWorkshop':
        if (actor.role !== 'TALLER') throw new ApiError(403, 'FORBIDDEN', 'Solo Taller puede finalizar esta fase.');
        requireStatus('IN_WORKSHOP');
        next.workshop_notes = input.workshopNotes?.trim() || null;
        next.status = row.requires_installation ? 'PENDING_INSTALLATION' : 'COMPLETED'; break;
      case 'install':
        throw new ApiError(409, 'INSTALLATION_MODULE_REQUIRED', 'La instalación debe registrarla el instalador asignado desde el módulo Instalaciones.');
      case 'close': requireRole(); requireStatus('COMPLETED','INSTALLED'); next.closed_at = now; break;
    }
    if (next.status === 'PENDING_INSTALLATION' && row.status !== 'PENDING_INSTALLATION') next.ready_for_installation_at = now;
    if (input.date || input.note) throw new ApiError(400, 'INVALID_DETAILS', 'Registra los datos de instalación en el módulo Instalaciones.');
    if (input.action !== 'finishPrinting' && input.receivedByWorkshop !== undefined) throw new ApiError(400, 'INVALID_DETAILS', 'Quien recibe en Taller solo corresponde al cierre de Impresión.');
    if (input.action !== 'finishWorkshop' && input.workshopNotes !== undefined) throw new ApiError(400, 'INVALID_DETAILS', 'Las observaciones de Taller solo corresponden al cierre de Taller.');
    const updated = (await tx.query<OrderRow>(`
      UPDATE orders SET status=$2,printing_completed_at=$3,workshop_started_at=$4,ready_for_installation_at=$5,
        installed_at=$6,installation_note=$7,closed_at=$8,printing_received_by_workshop=$9,
        workshop_notes=$10,updated_at=clock_timestamp(),version=version+1 WHERE id=$1 RETURNING *
    `, [id, next.status, next.printing_completed_at, next.workshop_started_at, next.ready_for_installation_at, next.installed_at, next.installation_note, next.closed_at, next.printing_received_by_workshop, next.workshop_notes])).rows[0];
    if (input.action === 'finishPrinting') await tx.query(`UPDATE order_product_materials
      SET consumed_at=$2 WHERE order_id=$1 AND consumed_at IS NULL`, [id, next.printing_completed_at]);
    const transitionSummary: Record<typeof input.action,string> = {
      send:'Envió la OT a producción.', finishPrinting:'Finalizó Impresión.', finishExternal:'Finalizó el servicio Externo.',
      startWorkshop:'Inició el trabajo de Taller.', finishWorkshop:'Finalizó el trabajo de Taller.',
      close:'Cerró administrativamente la OT.',
    };
    const transitionChanges: AuditChange[] = row.status === updated.status ? [] : [{ label:'Estado', before:row.status, after:updated.status }];
    if (input.receivedByWorkshop) transitionChanges.push({ label:'Recibe en Taller', after:input.receivedByWorkshop.trim() });
    if (input.date) transitionChanges.push({ label:'Fecha de instalación', after:input.date });
    if (input.note) transitionChanges.push({ label:'Observaciones', after:input.note });
    if (input.workshopNotes?.trim()) transitionChanges.push({ label:'Observaciones de Taller', after:input.workshopNotes.trim() });
    await event(tx, updated, actor.id, input.action, row.status, { summary:transitionSummary[input.action], changes:transitionChanges });
    return orderDto({ ...updated, special_payment: row.special_payment }, isAdmin(actor.role) ? await paymentsOf(tx, id) : [], actor.role);
  });
}

export interface ListQuery { page: number; pageSize: number; q?: string; status?: string; documentType?: string; category?: string; paymentStatus?: string; from?: string; to?: string }
export async function listOrders(db: Database, auth: AuthSession, input: ListQuery) {
  if (auth.user.role === 'APOYO_COMERCIAL' || auth.user.role === 'INSTALADOR' || auth.user.role === 'ADMIN_INSTALADORES') throw new ApiError(403, 'FORBIDDEN', 'Tu perfil no tiene acceso al historial general de órdenes.');
  if (input.paymentStatus && !isAdmin(auth.user.role)) throw new ApiError(403, 'FORBIDDEN', 'El filtro de cobros corresponde a Administración.');
  return db.transaction(async tx => {
    await tx.exec('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const params: unknown[] = [];
    const conditions = [visibility(auth.user, params)];
    const add = (sql: string, value: unknown) => { params.push(value); conditions.push(sql.replace('?', `$${params.length}`)); };
    if (input.q) add("position(lower(?) in lower(concat(o.number::text, ' ', lpad(o.number::text,4,'0'), ' ',c.name,' ',o.description))) > 0", input.q);
    if (input.status) add('o.status = ?', input.status);
    if (input.documentType) add('o.document_type = ?', input.documentType);
    if (input.category) add('o.category = ?', input.category);
    if (input.from) add("(o.created_at AT TIME ZONE 'America/Bogota')::date >= ?::date", input.from);
    if (input.to) add("(o.created_at AT TIME ZONE 'America/Bogota')::date <= ?::date", input.to);
    const paid = '(SELECT coalesce(sum(p.amount),0) FROM payments p WHERE p.order_id=o.id)';
    const collectible = "(o.value + CASE WHEN o.document_type='FACT' THEN round(o.value*0.19,2)+CASE WHEN o.financial_rule='NEW' THEN -(o.rete_fuente+o.rete_iva+o.ica) ELSE o.rete_fuente+o.rete_iva+o.ica END ELSE 0 END)";
    if (input.paymentStatus === 'PENDING') conditions.push(`c.special_payment=false AND ${paid}=0 AND ${collectible}>0`);
    if (input.paymentStatus === 'PARTIAL') conditions.push(`c.special_payment=false AND ${paid}>0 AND ${paid}<${collectible}`);
    if (input.paymentStatus === 'PAID') conditions.push(`${paid}>=${collectible}`);
    if (input.paymentStatus === 'OUTSTANDING') conditions.push(`${paid}<${collectible}`);
    if (input.paymentStatus === 'SPECIAL') conditions.push(`c.special_payment=true AND ${paid}<${collectible}`);
    const where = conditions.map(s => `(${s})`).join(' AND ');
    const total = Number((await tx.query<{ total: string }>(`SELECT count(*) AS total FROM orders o JOIN clients c ON c.id=o.client_id WHERE ${where}`, params)).rows[0].total);
    const rows = (await tx.query<OrderRow>(`SELECT o.*,c.special_payment,creator.name AS creator_name,creator.role AS creator_role,
      EXISTS (SELECT 1 FROM order_products p WHERE p.order_id=o.id AND NOT p.is_legacy) AS is_composite
      FROM orders o JOIN clients c ON c.id=o.client_id JOIN users creator ON creator.id=o.created_by
      WHERE ${where} ORDER BY o.number DESC LIMIT $${params.length+1} OFFSET $${params.length+2}`, [...params, input.pageSize, (input.page-1)*input.pageSize])).rows;
    const ids = rows.map(row => row.id);
    const payments = isAdmin(auth.user.role) && ids.length ? (await tx.query<PaymentRow>(`SELECT p.*,recorder.name AS recorded_by_name
      FROM payments p LEFT JOIN users recorder ON recorder.id=p.recorded_by
      WHERE p.order_id=ANY($1::uuid[]) ORDER BY p.date,p.recorded_at,p.id`, [ids])).rows : [];
    const clientRows = ids.length ? (await tx.query<{ id:string; name:string; created_at:Date|string; deleted_at:string|null; identification:string; phone:string; special_payment:boolean }>(
      `SELECT DISTINCT c.id,c.name,c.created_at,to_jsonb(c)->>'deleted_at' AS deleted_at,c.identification,c.phone,c.special_payment
       FROM clients c JOIN orders o ON o.client_id=c.id WHERE o.id=ANY($1::uuid[])`, [ids])).rows : [];
    return { items: rows.map(row => orderDto(row, payments.filter(p => p.order_id===row.id), auth.user.role,
      row.created_by === auth.user.id)), page: input.page, pageSize: input.pageSize, total,
      clients: clientRows.map(c => ({ id:c.id,name:c.name,identification:'',phone:'',createdAt:new Date(c.created_at).toISOString(),
        ...(c.deleted_at ? { deletedAt:c.deleted_at } : {}),
        ...(c.deleted_at && isAdmin(auth.user.role) ? { identification:c.identification,phone:c.phone,specialPayment:c.special_payment } : {}) })) };
  });
}

export async function getOrder(db: Database, auth: AuthSession, id: string) {
  return db.transaction(async tx => {
    await tx.exec('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const row = (await tx.query<OrderRow>(`SELECT o.*,c.special_payment,
      EXISTS (SELECT 1 FROM order_products p WHERE p.order_id=o.id AND NOT p.is_legacy) AS is_composite,
      EXISTS (SELECT 1 FROM order_activities a WHERE a.order_id=o.id AND
        (($2='DISENO' AND a.area='DESIGN' AND (a.assigned_user_id IS NULL OR a.assigned_user_id=$3))
          OR ($2='IMPRESION' AND a.area='PRINTING')
          OR ($2='TALLER' AND a.area='WORKSHOP'))) AS has_visible_activity
      FROM orders o JOIN clients c ON c.id=o.client_id WHERE o.id=$1`,
      [id, auth.user.role, auth.user.id])).rows[0];
    if (!row || !canRead(auth.user, row)) throw missing();
    const client = (await tx.query<{ id: string; name: string }>('SELECT id,name FROM clients WHERE id=$1', [row.client_id])).rows[0];
    const order = orderDto(row, isAdmin(auth.user.role) ? await paymentsOf(tx,id) : [], auth.user.role,
      row.created_by === auth.user.id);
    return { order, client };
  });
}
