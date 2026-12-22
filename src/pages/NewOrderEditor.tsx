import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { usePageMemory } from '../components/PageMemory';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, Check, FileText, Info, Plus, Save, Trash2 } from 'lucide-react';
import { useApp } from '../data/AppContext';
import type { Category, DocumentType, Material, OrderInput, OrderProduct, PaymentMethod, PrintingType, ProductionRoute, WorkOrder } from '../domain/types';
import { apiDesignerLoad, apiDesignerOptions, apiWorkOrder, usingApi } from '../data/api';
import { deleteOrderDraft, loadOrderDraft, saveOrderDraft, type OrderFormDraft } from '../data/orderDraft';
import { canDeferPrintMaterials, CATEGORIES, financials, formatCOP, formatMeasure, formatPesosInput, MATERIALS, normalize, roundMoney, today } from '../domain/utils';
import { Button, Card, Field, PageHeader } from '../components/ui';
import './orders.css';

type Area = 'DESIGN' | 'PRINTING' | 'WORKSHOP' | 'EXTERNAL';
type MaterialDraft = { key: string; material: Material; length: string; width: string };
type ProductDraft = {
  key: string; id?: string; description: string; quantity: string; unitValue: string;
  printingCompleted?: boolean; laserMinutes?: string;
  design: boolean; printing: boolean; printingType: PrintingType; workshop: boolean; external: boolean;
  designerId: string; materials: MaterialDraft[];
};
const paymentMethods: { value: Exclude<PaymentMethod, 'LEGACY'>; label: string }[] = [
  { value: 'EFECTIVO', label: 'Efectivo' },
  { value: 'BANCOLOMBIA', label: 'Bancolombia' },
  { value: 'DAVIVIENDA', label: 'Davivienda' },
];
const draftMaterial = (): MaterialDraft => ({ key: crypto.randomUUID(), material: 'Panaflex', length: '', width: '' });
const draftProduct = (): ProductDraft => ({
  key: crypto.randomUUID(), description: '', quantity: '1', unitValue: '',
  design: false, printing: false, printingType: 'PRINT', workshop: false, external: false, designerId: '', materials: [],
});
const moneyInput = (value: string) => Number(value.replace(/\./g, '')) || 0;
function lineValue(product: ProductDraft): number {
  return roundMoney((Number(product.quantity) || 0) * moneyInput(product.unitValue));
}
function routeFor(products: ProductDraft[]): ProductionRoute {
  const printing = products.some(product => product.printing);
  const workshop = products.some(product => product.workshop);
  const external = products.some(product => product.external);
  if (external && (printing || workshop)) return 'MULTI_AREA';
  if (external) return 'EXTERNO';
  if (!printing && !workshop) return 'MULTI_AREA';
  if (printing && workshop) return 'PRINT_WORKSHOP';
  if (printing) return 'PRINT_ONLY';
  return 'WORKSHOP_ONLY';
}
function orderedActivities(product: ProductDraft, creatorDesignerId?: string): { area: Area; assignedUserId?: string; printingType?: PrintingType; laserMinutes?: number }[] {
  const activities: { area: Area; assignedUserId?: string; printingType?: PrintingType; laserMinutes?: number }[] = [];
  if (creatorDesignerId) activities.push({ area: 'DESIGN', assignedUserId: creatorDesignerId });
  else if (product.design) activities.push({ area: 'DESIGN', ...(product.designerId ? { assignedUserId: product.designerId } : {}) });
  if (product.printing) activities.push({ area: 'PRINTING', printingType: product.printingType,
    ...(product.printingType === 'LASER' && product.laserMinutes ? { laserMinutes: Number(product.laserMinutes) } : {}) });
  if (product.workshop) activities.push({ area: 'WORKSHOP' });
  if (product.external) activities.push({ area: 'EXTERNAL' });
  return activities;
}

/** New orders have one commercial parent and independent production activities. */
export function NewOrderEditor({ initialClientId, existing }: { initialClientId: string; existing?: WorkOrder }) {
  const pageMemory = usePageMemory();
  const { data, user, createOrder, updateOrder, saveClient, toast } = useApp();
  const navigate = useNavigate();
  const [clientId, setClientId] = useState(existing?.clientId || initialClientId);
  const [clientQuery, setClientQuery] = useState('');
  const [clientPickerOpen, setClientPickerOpen] = useState(false);
  const [activeClientIndex, setActiveClientIndex] = useState(-1);
  const [newClientOpen, setNewClientOpen] = useState(false);
  const [clientName, setClientName] = useState('');
  const [clientPhone, setClientPhone] = useState('');
  const [clientIdentification, setClientIdentification] = useState('');
  const [clientSpecial, setClientSpecial] = useState(false);
  const [clientError, setClientError] = useState('');
  const [category, setCategory] = useState<Category>(existing?.category || 'Otras');
  const [documentType, setDocumentType] = useState<DocumentType>(existing?.documentType || 'REM');
  const [requiresInstallation, setRequiresInstallation] = useState(existing?.requiresInstallation || false);
  const [products, setProducts] = useState<ProductDraft[]>([draftProduct()]);
  const [loadingProducts, setLoadingProducts] = useState(!!existing && usingApi);
  const [reteFuente, setReteFuente] = useState(existing ? String(existing.reteFuente) : '');
  const [reteIva, setReteIva] = useState(existing ? String(existing.reteIva) : '');
  const [ica, setIca] = useState(existing ? String(existing.ica) : '');
  const [invoiceIncluded, setInvoiceIncluded] = useState(Boolean(existing?.invoiceReference));
  const [invoiceReference, setInvoiceReference] = useState(existing?.invoiceReference || '');
  const [paymentAmount, setPaymentAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<Exclude<PaymentMethod, 'LEGACY'>>('EFECTIVO');
  const [draftRestored, setDraftRestored] = useState(false);
  const [remoteDesigners, setRemoteDesigners] = useState<Array<{ id: string; name: string }>>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [draftReady, setDraftReady] = useState(Boolean(existing));
  const errorRef = useRef<HTMLDivElement>(null);
  const draftEnabledRef = useRef(true);
  const draftLoadedRef = useRef(false);
  const productsLoadedRef = useRef(false);
  const original = useRef(existing);
  const draftPayloadRef = useRef<OrderFormDraft | null>(null);
  const pendingDraftSaveRef = useRef<Promise<unknown>>(Promise.resolve());
  const client = data.clients.find(item => item.id === clientId && (!item.deletedAt || existing?.clientId === item.id));
  const base = roundMoney(products.reduce((sum, product) => sum + lineValue(product) +
    (product.printing && product.printingType === 'LASER' && product.printingCompleted ? (Number(product.laserMinutes) || 0)*1000 : 0), 0));
  const laserOnlyDeferred = documentType === 'FACT' && base === 0 && products.every(product =>
    product.printing && product.printingType === 'LASER' && !product.workshop && !product.external);
  const autoRetentions = documentType === 'FACT' && base > 524000 ? {
    reteFuente: roundMoney(base * .04), reteIva: roundMoney(base * .0285), ica: roundMoney(base * .007),
  } : { reteFuente: 0, reteIva: 0, ica: 0 };
  const retentions = documentType === 'REM'
    ? { reteFuente: 0, reteIva: 0, ica: 0 }
    : existing
      ? { reteFuente: Number(reteFuente) || 0, reteIva: Number(reteIva) || 0, ica: Number(ica) || 0 }
      : autoRetentions;
  const preview = financials({ value: base, documentType, financialRule: existing?.financialRule || 'NEW', specialPayment: client?.specialPayment,
    ...retentions, payments: existing?.payments || (paymentAmount ? [{ id: '', date: today(), amount: moneyInput(paymentAmount), recordedBy: user?.id || '' }] : []) });
  const initialPaymentRequired = preview.collectible > 0 && !client?.specialPayment;
  const route = routeFor(products);
  const designerCreatorId = !existing && user?.role === 'DISENO' ? user.id : undefined;
  const clientTerm = normalize(clientQuery.trim());
  const filteredClients = data.clients.filter(item => !item.deletedAt && (!clientTerm || normalize(`${item.name} ${item.identification} ${item.phone}`).includes(clientTerm)));
  const designers = [...new Map([
    ...data.users.filter(person => person.role === 'DISENO' && person.active).map(person => ({ id: person.id, name: person.name })),
    ...remoteDesigners,
    ...(user?.role === 'DISENO' && user.active ? [{ id: user.id, name: user.name }] : []),
  ].map(person => [person.id, person])).values()];

  useEffect(() => {
    if (!usingApi || !user || !['ADMINMASTER', 'ADMIN_GENERAL', 'APOYO_COMERCIAL'].includes(user.role)) return;
    let active = true;
    void (user.role === 'APOYO_COMERCIAL' ? apiDesignerOptions() : apiDesignerLoad()).then(result => {
      if (active) setRemoteDesigners(result.items.map(person => ({ id: person.id, name: person.name })));
    }).catch(() => {
      // The order can still be saved unassigned if the workload query is temporarily unavailable.
    });
    return () => { active = false; };
  }, [user?.id, user?.role]);

  useEffect(() => {
    if (!clientId || clientQuery) return;
    const selected = data.clients.find(item => item.id === clientId && (!item.deletedAt || existing?.clientId === item.id));
    if (selected) setClientQuery(selected.name);
  }, [clientId, clientQuery, data.clients]);

  useEffect(() => {
    if (existing || !user || draftLoadedRef.current) return;
    let active = true;
    void loadOrderDraft<OrderFormDraft>(user.id).then(draft => {
      if (!active) return;
      draftLoadedRef.current = true;
      if (draft) {
        const payload = draft.payload;
        setClientId(payload.clientId || initialClientId);
        setCategory(payload.category || 'Otras');
        setRequiresInstallation(Boolean(payload.requiresInstallation));
        setPaymentAmount(payload.paymentAmount || '');
        setPaymentMethod(payload.paymentMethod || 'EFECTIVO');
        setDraftRestored(true);
        setProducts(payload.products?.length ? payload.products.map(product => ({
          ...product,
          key: product.key || crypto.randomUUID(),
          printingType: product.printingType || 'PRINT',
          materials: (product.materials || []).map(material => ({ ...material, key: material.key || crypto.randomUUID() })),
        })) : [draftProduct()]);
      }
      setDraftReady(true);
    }).catch(reason => {
      if (!active) return;
      setError(reason instanceof Error ? reason.message : 'No fue posible cargar el borrador.');
      setDraftReady(true);
    });
    return () => { active = false; };
  }, [existing?.id, user?.id]);

  useEffect(() => {
    if (existing || !user || !draftReady || !draftEnabledRef.current) return;
    const payload: OrderFormDraft = { clientId, category, requiresInstallation, paymentAmount, paymentMethod, products };
    draftPayloadRef.current = payload;
    const timer = window.setTimeout(() => {
      if (!draftEnabledRef.current) return;
      pendingDraftSaveRef.current = pendingDraftSaveRef.current.catch(() => undefined).then(() => saveOrderDraft(user.id, payload)).catch(reason => {
        setError(reason instanceof Error ? reason.message : 'No fue posible guardar el borrador.');
      });
    }, 600);
    return () => window.clearTimeout(timer);
  }, [existing?.id, user?.id, draftReady, clientId, category, requiresInstallation, paymentAmount, paymentMethod, products]);

  useEffect(() => () => {
    if (existing || !user || !draftReady || !draftEnabledRef.current || !draftPayloadRef.current) return;
    const payload = draftPayloadRef.current;
    pendingDraftSaveRef.current = pendingDraftSaveRef.current.catch(() => undefined).then(() => saveOrderDraft(user.id, payload));
  }, [existing?.id, user?.id, draftReady]);

  useEffect(() => {
    if (!existing || productsLoadedRef.current) return;
    let active = true;
    const toDraft = (items: OrderProduct[]) => items.map(product => ({
      key: product.id || crypto.randomUUID(), id: product.id, description: product.description, quantity: String(product.quantity),
      printingCompleted: product.activities.some(activity => activity.area === 'PRINTING' && activity.status === 'COMPLETED'),
      laserMinutes: String(product.activities.find(activity => activity.area === 'PRINTING')?.laserMinutes ?? ''),
      unitValue: formatPesosInput(product.unitValue ?? 0),
      design: product.activities.some(activity => activity.area === 'DESIGN'),
      printing: product.activities.some(activity => activity.area === 'PRINTING'),
      printingType: product.activities.find(activity => activity.area === 'PRINTING')?.printingType || 'PRINT' as PrintingType,
      workshop: product.activities.some(activity => activity.area === 'WORKSHOP'),
      external: product.activities.some(activity => activity.area === 'EXTERNAL'),
      designerId: product.activities.find(activity => activity.area === 'DESIGN')?.assignedUserId || '',
      materials: product.materials.map(material => ({ key: material.id || crypto.randomUUID(), material: material.material,
        length: String(material.length), width: String(material.width) })),
    }));
    if (!usingApi) { setProducts(toDraft(existing.products || [])); setLoadingProducts(false); productsLoadedRef.current = true; return; }
    void apiWorkOrder(existing.id).then(result => {
      if (active && original.current) {
        original.current = { ...original.current, products: result.products };
        setProducts(toDraft(result.products)); setLoadingProducts(false); productsLoadedRef.current = true;
      }
    }).catch(reason => {
      if (active) { setError(reason instanceof Error ? reason.message : 'No fue posible cargar los productos de la OT.'); setLoadingProducts(false); }
    });
    return () => { active = false; };
  }, [existing?.id]);

  function updateProduct(key: string, update: Partial<ProductDraft>) {
    setProducts(current => current.map(product => product.key === key ? { ...product, ...update } : product));
    setError('');
  }
  function updateMaterial(product: ProductDraft, key: string, update: Partial<MaterialDraft>) {
    updateProduct(product.key, { materials: product.materials.map(item => item.key === key ? { ...item, ...update } : item) });
  }
  function selectClient(nextClient: (typeof data.clients)[number]) {
    setClientId(nextClient.id);
    setClientQuery(nextClient.name);
    setClientPickerOpen(false);
    setActiveClientIndex(-1);
    setError('');
  }
  function handleClientKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Escape') {
      setClientPickerOpen(false);
      setActiveClientIndex(-1);
      return;
    }
    if (!filteredClients.length || !['ArrowDown', 'ArrowUp', 'Enter'].includes(event.key)) return;
    if (event.key === 'Enter') {
      if (!clientPickerOpen || activeClientIndex < 0) return;
      event.preventDefault();
      selectClient(filteredClients[activeClientIndex]);
      return;
    }
    event.preventDefault();
    setClientPickerOpen(true);
    setActiveClientIndex(current => event.key === 'ArrowDown'
      ? current >= filteredClients.length - 1 ? 0 : current + 1
      : current <= 0 ? filteredClients.length - 1 : current - 1);
  }
  async function addClient() {
    if (!clientName.trim() || !clientPhone.trim()) { setClientError('Nombre y celular son obligatorios.'); return; }
    if (documentType === 'FACT' && !clientIdentification.trim()) { setClientError('La identificación es obligatoria para FACT.'); return; }
    try {
      const created = await saveClient({ name: clientName.trim(), phone: clientPhone.trim(), identification: clientIdentification.trim(), specialPayment: clientSpecial });
      setClientId(created.id); setClientQuery(created.name); setClientPickerOpen(false); setNewClientOpen(false); setClientError(''); setClientName(''); setClientPhone(''); setClientIdentification('');
      toast('Cliente agregado al directorio.');
    } catch (reason) { setClientError(reason instanceof Error ? reason.message : 'No fue posible guardar el cliente.'); }
  }
  function validate(): string {
    if (!client) return 'Selecciona un cliente.';
    if (loadingProducts) return 'Espera a que carguen los productos de esta OT.';
    if (documentType === 'FACT' && !client.identification.trim()) return 'Las órdenes FACT requieren identificación del cliente.';
    if (documentType === 'FACT' && existing
      && [reteFuente, reteIva, ica].some(value => {
        const amount = Number(value);
        return !Number.isFinite(amount) || amount < 0 || amount > 999999999999.99 || Number(amount.toFixed(2)) !== amount;
      })) return 'Cada retención debe ser un importe no negativo con máximo dos decimales.';
    if (existing && documentType === 'FACT' && invoiceIncluded && !invoiceReference.trim()) {
      return 'Escribe la referencia de facturación o desmarca Incluir Facturación.';
    }
    if (!products.length) return 'Agrega al menos un producto o trabajo.';
    if (!Number.isSafeInteger(base) || base < 0 || base === 0 && !laserOnlyDeferred) return 'El valor total debe ser un número entero de pesos mayor que cero, salvo cuando una FACT corresponda únicamente al corte láser.';
    for (const [index, product] of products.entries()) {
      const label = `Producto ${index + 1}`;
      if (!product.description.trim()) return `${label}: escribe una descripción.`;
      if (!Number.isSafeInteger(Number(product.quantity)) || Number(product.quantity) < 1) return `${label}: indica una cantidad entera mayor que cero.`;
      if (!Number.isSafeInteger(moneyInput(product.unitValue)) || moneyInput(product.unitValue) < 0) return `${label}: indica un valor unitario válido.`;
      if (product.printing && product.printingType === 'LASER' && product.printingCompleted &&
        (!Number.isSafeInteger(Number(product.laserMinutes)) || Number(product.laserMinutes) < 1)) return `${label}: indica los minutos del Corte Láser finalizado.`;
      if (!orderedActivities(product, designerCreatorId).length) return `${label}: selecciona al menos un área de trabajo.`;
      if (!designerCreatorId && product.design && !product.designerId) return `${label}: selecciona el diseñador responsable.`;
      if (product.printing && product.printingType === 'PRINT' && !product.materials.length
        && !(canDeferPrintMaterials(user?.role) && product.design)) return `${label}: agrega al menos un material para Impresión.`;
      for (const material of product.printing && product.printingType === 'PRINT' ? product.materials : []) {
        if (!Number.isFinite(Number(material.length)) || Number(material.length) <= 0 || !Number.isFinite(Number(material.width)) || Number(material.width) <= 0 ||
          Math.abs(Number(material.length) * 1000 - Math.round(Number(material.length) * 1000)) > .0001 ||
          Math.abs(Number(material.width) * 1000 - Math.round(Number(material.width) * 1000)) > .0001) return `${label}: cada material necesita largo y ancho positivos, con máximo tres decimales.`;
      }
    }
    if (!existing && preview.collectible > 0 && !client.specialPayment && !paymentAmount) return 'Este cliente requiere un abono o pago inicial al crear la OT.';
    if (!existing && paymentAmount && (!Number.isFinite(moneyInput(paymentAmount)) || moneyInput(paymentAmount) <= 0 || moneyInput(paymentAmount) > preview.collectible)) return 'El abono inicial debe ser mayor que cero y no superar el total por cobrar.';
    if (existing && preview.balance < 0) return 'El nuevo total por cobrar no puede ser menor a los pagos ya registrados.';
    return '';
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const issue = validate();
    if (issue) { setError(existing ? `La orden no se pudo editar por: ${issue}` : issue); requestAnimationFrame(() => errorRef.current?.focus()); return; }
    const orderProducts = products.map(product => ({
      ...(product.id ? { id: product.id } : {}),
      description: product.description.trim(), quantity: Number(product.quantity), unitValue: moneyInput(product.unitValue),
      materials: product.printing && product.printingType === 'PRINT' ? product.materials.map(item => ({ material: item.material, length: Number(item.length), width: Number(item.width) })) : [],
      activities: orderedActivities(product, designerCreatorId),
    }));
    const description = products.map((product, index) => `${index + 1}. ${product.description.trim()}`).join('\n');
    const input: OrderInput = {
      number: existing?.number || 0, clientId, description, value: base, category, documentType, route, requiresInstallation,
      // The server derives the compatibility printing summary from product materials.
      printing: undefined,
      ...(existing ? retentions : {}),
      ...(existing && documentType === 'FACT' ? { invoiceReference: invoiceIncluded ? invoiceReference.trim() : null } : {}),
      products: orderProducts,
      ...(!existing && paymentAmount ? { initialPayment: { date: today(), amount: moneyInput(paymentAmount), method: paymentMethod } } : {}),
    };
    setSaving(true); setError('');
    try {
      if (existing) {
        await updateOrder(existing.id, input, original.current);
        toast('Orden editada correctamente.');
        pageMemory.forget(`/orders/${existing.id}/edit`);
        navigate(`/orders/${existing.id}`);
      } else {
        const created = await createOrder(input);
        pageMemory.forget('/orders/new');
        draftEnabledRef.current = false;
        if (user) {
          try { await pendingDraftSaveRef.current.catch(() => undefined); await deleteOrderDraft(user.id); }
          catch { toast('La OT fue creada, pero no fue posible retirar su borrador.', 'error'); }
        }
        toast('Orden creada y distribuida entre las áreas seleccionadas.');
        navigate(user?.role === 'APOYO_COMERCIAL' ? '/orders/new' : `/orders/${created.id}`, { replace: user?.role === 'APOYO_COMERCIAL' });
      }
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : 'No fue posible guardar la OT.';
      setError(existing ? `La orden no se pudo editar por: ${message}` : message);
      requestAnimationFrame(() => errorRef.current?.focus());
    } finally { setSaving(false); }
  }

  return <div className="page-stack order-form-page">
    {user?.role !== 'APOYO_COMERCIAL' && <Link className="order-back-link" to={existing ? `/orders/${existing.id}` : '/orders'}><ArrowLeft size={17} /> {existing ? 'Volver a la OT' : 'Órdenes de trabajo'}</Link>}
    <PageHeader eyebrow={existing ? `OT #${String(existing.number).padStart(4, '0')}` : 'ÓRDENES DE TRABAJO / NUEVA ORDEN'} title={existing ? 'Editar orden de trabajo' : 'Nueva orden de trabajo'} description="Registra una sola venta con los productos y tareas que realizará cada área." />
    <form onSubmit={submit} noValidate className="order-editor-layout">
      <div className="stack order-editor-main">
        {error && <div className="notice notice-warning" role="alert" tabIndex={-1} ref={errorRef}>{error}</div>}
        {draftRestored && !existing && <div className="notice notice-info" role="status">Se recuperó el borrador. El tipo de documento inicia en REM; confirma o selecciona el documento correcto antes de guardar.</div>}
        <Card className="order-form-section">
          <div className="order-section-heading"><span>01</span><h2>Cliente y documento</h2></div>
          <div className="form-grid">
            <Field label="Número de OT" htmlFor="ot-number" hint="El servidor asigna el siguiente número al guardar."><input id="ot-number" className="input" value={existing ? String(existing.number) : 'Asignado al guardar'} readOnly /></Field>
            <Field label="Buscar y seleccionar cliente *" htmlFor="ot-client-search"><div className="order-client-picker" onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) { setClientPickerOpen(false); setActiveClientIndex(-1); } }}><input id="ot-client-search" className="input" type="search" role="combobox" aria-autocomplete="list" aria-expanded={clientPickerOpen} aria-controls="ot-client-options" aria-activedescendant={clientPickerOpen && activeClientIndex >= 0 && activeClientIndex < filteredClients.length ? `ot-client-option-${filteredClients[activeClientIndex].id}` : undefined} aria-required="true" autoComplete="off" value={clientQuery} onFocus={() => { const selectedIndex = filteredClients.findIndex(item => item.id === clientId); setClientPickerOpen(true); setActiveClientIndex(filteredClients.length ? Math.max(0, selectedIndex) : -1); }} onKeyDown={handleClientKeyDown} onChange={event => { setClientQuery(event.target.value); setClientId(''); setClientPickerOpen(true); setActiveClientIndex(0); setError(''); }} placeholder="Nombre, identificación o celular" />{clientPickerOpen && <div id="ot-client-options" className="order-client-options" role="listbox" aria-label="Resultados de clientes">{filteredClients.length ? filteredClients.map((item, index) => <button id={`ot-client-option-${item.id}`} key={item.id} type="button" role="option" aria-selected={item.id === clientId} className={`order-client-option ${index === activeClientIndex ? 'is-active' : ''}`} onMouseEnter={() => setActiveClientIndex(index)} onClick={() => selectClient(item)}><strong>{item.name}</strong><span>{[item.identification, item.phone].filter(Boolean).join(' · ') || 'Sin identificación ni celular'}</span></button>) : <p className="order-client-empty" role="status">No se encontraron clientes.</p>}</div>}</div></Field>
          </div>
          {client && <div className="order-client-selected"><div><strong>{client.name}</strong><span>{client.phone} · {client.specialPayment ? 'Pago especial: no requiere abono inicial' : 'Requiere abono inicial'}</span></div><Check size={18} /></div>}
          <div className="order-client-actions">{user?.role !== 'APOYO_COMERCIAL' && <Link className="btn btn-secondary" to="/clients">Consultar clientes</Link>}<Button type="button" variant="secondary" onClick={() => setNewClientOpen(value => !value)}>{newClientOpen ? 'Cancelar' : 'Nuevo cliente'}</Button></div>
          {newClientOpen && <div className="order-inline-client"><div className="form-grid"><Field label="Nombre / razón social *" htmlFor="new-client-name"><input id="new-client-name" className="input" value={clientName} onChange={event => setClientName(event.target.value)} /></Field><Field label="Celular *" htmlFor="new-client-phone"><input id="new-client-phone" className="input" type="tel" value={clientPhone} onChange={event => setClientPhone(event.target.value)} /></Field><Field label="NIT o identificación" htmlFor="new-client-identification" hint="Obligatorio si requiere FACT."><input id="new-client-identification" className="input" value={clientIdentification} onChange={event => setClientIdentification(event.target.value)} /></Field></div><label className="order-install-toggle"><input type="checkbox" checked={clientSpecial} onChange={event => setClientSpecial(event.target.checked)} /><span><strong>Cliente de pago especial</strong><small>Puede registrar OTs sin abono inicial; su saldo se verá como Especial.</small></span></label>{clientError && <p className="order-field-error" role="alert">{clientError}</p>}<Button type="button" variant="secondary" onClick={() => void addClient()}>Agregar cliente</Button></div>}
          <fieldset className="order-choice-fieldset order-composite-choice"><legend>Tipo de documento</legend><div className="order-document-options"><label className={`order-choice-card ${documentType === 'REM' ? 'is-selected' : ''}`}><input type="radio" name="documentType" checked={documentType === 'REM'} onChange={() => setDocumentType('REM')} /><FileText size={18} /> REM</label><label className={`order-choice-card ${documentType === 'FACT' ? 'is-selected' : ''}`}><input type="radio" name="documentType" checked={documentType === 'FACT'} onChange={() => setDocumentType('FACT')} /><FileText size={18} /> FACT · IVA 19 %</label></div></fieldset>
          <fieldset className="order-choice-fieldset order-composite-choice"><legend>Categoría comercial</legend><div className="order-category-options">{CATEGORIES.map(item => <label key={item} className={`order-choice-card ${category === item ? 'is-selected' : ''}`}><input type="radio" name="category" checked={category === item} onChange={() => setCategory(item)} />{item}</label>)}</div></fieldset>
        </Card>
        <Card className="order-form-section">
          <div className="order-section-heading"><span>02</span><h2>Productos y trabajos de la venta</h2></div>
          <p className="order-help-text">Cada producto tiene un precio comercial; sus actividades internas distribuyen el trabajo sin duplicar la venta.</p>
          {loadingProducts && <p className="muted">Cargando productos de esta OT…</p>}
          <div className="order-product-list">{products.map((product, index) => <section className="order-product-card" key={product.key} aria-label={`Producto ${index + 1}`}>
            <div className="order-product-heading"><h3>Producto {index + 1}</h3>{products.length > 1 && <Button type="button" variant="secondary" onClick={() => setProducts(current => current.filter(item => item.key !== product.key))}><Trash2 size={15} /> Quitar</Button>}</div>
            <Field label="Descripción del producto *" htmlFor={`product-description-${product.key}`}><textarea id={`product-description-${product.key}`} className="textarea" rows={2} value={product.description} onChange={event => updateProduct(product.key, { description: event.target.value })} required /></Field>
            <div className="order-product-pricing"><Field label="Cantidad *" htmlFor={`product-quantity-${product.key}`}><input id={`product-quantity-${product.key}`} className="input" type="number" min="1" step="1" value={product.quantity} onChange={event => updateProduct(product.key, { quantity: event.target.value })} required /></Field><Field label="Valor unitario antes de IVA (COP) *" htmlFor={`product-price-${product.key}`}><input id={`product-price-${product.key}`} className="input" inputMode="numeric" value={product.unitValue} onChange={event => updateProduct(product.key, { unitValue: formatPesosInput(event.target.value) })} required /></Field><div className="order-line-total"><span>Subtotal</span><strong>{formatCOP(lineValue(product))}</strong></div></div>
            <fieldset className="order-choice-fieldset order-composite-areas"><legend>Áreas que intervienen *</legend><div className="order-area-choices">{([
              ['design', 'Diseño'], ['printing', 'Impresión'], ['workshop', 'Taller'], ['external', 'Externo'],
            ] as const).filter(([key]) => !(designerCreatorId && key === 'design')).map(([key, label]) => <label key={key} className={`order-choice-card ${product[key] ? 'is-selected' : ''}`}><input type="checkbox" checked={product[key]} onChange={event => updateProduct(product.key, {
              [key]: event.target.checked,
              ...(key === 'printing' && !event.target.checked ? { materials: [] } : {}),
              ...(key === 'design' && !event.target.checked ? { designerId: '' } : {}),
            })} />{label}</label>)}</div></fieldset>
            {designerCreatorId && <p className="order-help-text"><Info size={14} /> La actividad de Diseño se asignará automáticamente a tu perfil.</p>}
            {!designerCreatorId && product.design && <Field label="Asignar diseñador *" htmlFor={`product-designer-${product.key}`} hint="Selecciona quién será responsable de esta actividad."><select id={`product-designer-${product.key}`} className="select" value={product.designerId} onChange={event => updateProduct(product.key, { designerId: event.target.value })} required><option value="">Selecciona un diseñador</option>{designers.map(designer => <option key={designer.id} value={designer.id}>{designer.name}</option>)}</select></Field>}
            {product.printing && <fieldset className="order-choice-fieldset order-printing-type"><legend>Trabajo del área de Impresión *</legend><div className="order-document-options"><label className={`order-choice-card ${product.printingType === 'PRINT' ? 'is-selected' : ''}`}><input type="radio" name={`printing-type-${product.key}`} checked={product.printingType === 'PRINT'} onChange={() => updateProduct(product.key, { printingType: 'PRINT' })} /> Impresión</label><label className={`order-choice-card ${product.printingType === 'LASER' ? 'is-selected' : ''}`}><input type="radio" name={`printing-type-${product.key}`} checked={product.printingType === 'LASER'} onChange={() => updateProduct(product.key, { printingType: 'LASER', materials: [] })} /> Corte láser</label></div></fieldset>}
            {product.printing && product.printingType === 'LASER' && <p className="order-help-text"><Info size={14} /> El corte láser se cobrará a $1.000 COP por minuto cuando Impresión registre el tiempo utilizado.</p>}
            {existing && product.printing && product.printingType === 'LASER' && product.printingCompleted && <Field label="Minutos de Corte Láser finalizado" htmlFor={`product-laser-${product.key}`} hint="La corrección actualiza el cargo de $1.000 COP por minuto y el total de la OT."><input id={`product-laser-${product.key}`} className="input" type="number" min="1" step="1" value={product.laserMinutes || ''} onChange={event => updateProduct(product.key, { laserMinutes: event.target.value })} /></Field>}
            {product.printing && product.printingType === 'PRINT' && <div className="order-product-materials"><div className="order-product-heading"><div><h4>Materiales de impresión</h4><p className="order-help-text">Obligatorio: agrega al menos un material para guardar la OT.</p></div><Button type="button" variant="secondary" onClick={() => updateProduct(product.key, { materials: [...product.materials, draftMaterial()] })}><Plus size={15} /> Agregar material</Button></div>{product.materials.map((material, materialIndex) => <div className="order-material-row" key={material.key}><Field label={`Material ${materialIndex + 1}`} htmlFor={`material-${material.key}`}><select id={`material-${material.key}`} className="select" value={material.material} onChange={event => updateMaterial(product, material.key, { material: event.target.value as Material })}>{MATERIALS.map(item => <option key={item} value={item}>{item}</option>)}</select></Field><Field label="Largo (m)" htmlFor={`material-length-${material.key}`}><input id={`material-length-${material.key}`} className="input" type="number" min="0.001" step="0.001" value={material.length} onChange={event => updateMaterial(product, material.key, { length: event.target.value })} /></Field><Field label="Ancho (m)" htmlFor={`material-width-${material.key}`}><input id={`material-width-${material.key}`} className="input" type="number" min="0.001" step="0.001" value={material.width} onChange={event => updateMaterial(product, material.key, { width: event.target.value })} /></Field><span className="order-material-area">{formatMeasure((Number(material.length) || 0) * (Number(material.width) || 0))} m²</span><button type="button" className="order-material-remove" aria-label={`Quitar material ${materialIndex + 1}`} onClick={() => updateProduct(product.key, { materials: product.materials.filter(item => item.key !== material.key) })}><Trash2 size={16} /></button></div>)}</div>}
          </section>)}</div>
          <Button type="button" variant="secondary" onClick={() => setProducts(current => [...current, draftProduct()])}><Plus size={17} /> Agregar otro producto</Button>
          <label className="order-install-toggle"><input type="checkbox" checked={requiresInstallation} onChange={event => setRequiresInstallation(event.target.checked)} /><span><strong>Esta OT requiere instalación</strong><small>Si no aplica, deja esta opción desmarcada.</small></span></label>
        </Card>
        {existing && documentType === 'FACT' && <Card className="order-form-section">
          <div className="order-section-heading"><span>03</span><h2>FACTURADO</h2></div>
          <label className="order-install-toggle">
            <input type="checkbox" checked={invoiceIncluded} onChange={event => setInvoiceIncluded(event.target.checked)} />
            <span className="order-invoice-include-icon"><Plus size={17} aria-hidden="true" /></span>
            <span><strong>Incluir Facturación</strong><small>Marca esta casilla e ingresa la referencia de facturación.</small></span>
          </label>
          {invoiceIncluded && <Field label="Referencia de facturación *" htmlFor="invoice-reference" hint="Ejemplo: FE#2394">
            <input id="invoice-reference" className="input" value={invoiceReference} onChange={event => setInvoiceReference(event.target.value)} maxLength={100} placeholder="FE#2394" required />
          </Field>}
        </Card>}
        {documentType === 'FACT' && existing && <Card className="order-form-section">
          <div className="order-section-heading"><span>04</span><h2>Retenciones de FACT</h2></div>
          <p className="order-help-text">Al crear una FACT las retenciones se calculan automáticamente. Solo Administración puede cambiarlas desde Editar OT.</p>
          <div className="order-retention-grid">
            <Field label="RETE FUENTE (COP)" htmlFor="edit-rete-fuente"><input id="edit-rete-fuente" className="input" type="number" min="0" step="0.01" value={reteFuente} onChange={event => setReteFuente(event.target.value)} /></Field>
            <Field label="RETE IVA (COP)" htmlFor="edit-rete-iva"><input id="edit-rete-iva" className="input" type="number" min="0" step="0.01" value={reteIva} onChange={event => setReteIva(event.target.value)} /></Field>
            <Field label="ICA (COP)" htmlFor="edit-ica"><input id="edit-ica" className="input" type="number" min="0" step="0.01" value={ica} onChange={event => setIca(event.target.value)} /></Field>
          </div>
          <Button type="button" variant="secondary" onClick={() => {
            setReteFuente(String(autoRetentions.reteFuente));
            setReteIva(String(autoRetentions.reteIva));
            setIca(String(autoRetentions.ica));
          }}>Recalcular según valor actual</Button>
        </Card>}
        {!existing && <Card className="order-form-section">
          <div className="order-section-heading"><span>03</span><h2>Pago al crear la OT</h2></div>
          <p className="order-help-text">{client?.specialPayment ? 'Este cliente puede quedar como Especial sin abono inicial.' : laserOnlyDeferred ? 'El cobro se calculará cuando Impresión registre los minutos del corte láser.' : 'Registra el abono o pago recibido al crear la OT.'}</p>
          <div className="form-grid"><Field label={`Valor recibido (COP)${initialPaymentRequired ? ' *' : ''}`} htmlFor="initial-payment"><input id="initial-payment" className="input" inputMode="numeric" value={paymentAmount} onChange={event => setPaymentAmount(formatPesosInput(event.target.value))} placeholder={initialPaymentRequired ? 'Obligatorio' : 'Opcional'} /></Field><Field label="Medio de pago" htmlFor="initial-payment-method"><select id="initial-payment-method" className="select" value={paymentMethod} onChange={event => setPaymentMethod(event.target.value as Exclude<PaymentMethod, 'LEGACY'>)} disabled={!paymentAmount}>{paymentMethods.map(method => <option key={method.value} value={method.value}>{method.label}</option>)}</select></Field></div>
        </Card>}
      </div>
      <aside className="order-preview-column"><Card className="order-preview-card"><div className="order-preview-cover"><FileText size={32} /><span>INTERMEDIOS PRECISION</span><h2>Resumen de la OT</h2><p>{products.length} {products.length === 1 ? 'producto' : 'productos'} · {client?.name || 'Cliente por seleccionar'}</p></div><div className="order-preview-body"><dl className="order-summary-list"><div><dt>Número OT</dt><dd>{existing ? `#${existing.number}` : 'Automático'}</dd></div><div><dt>Documento</dt><dd>{documentType}</dd></div><div><dt>Valor antes de IVA</dt><dd>{formatCOP(base)}</dd></div>{documentType === 'FACT' && <><div><dt>IVA 19 %</dt><dd>+ {formatCOP(preview.iva)}</dd></div><div><dt>Retenciones</dt><dd>{existing?.financialRule === 'LEGACY' ? '+' : '−'} {formatCOP(preview.retentions)}</dd></div></>}<div><dt>{existing ? 'Pagos registrados' : 'Abono inicial'}</dt><dd>− {formatCOP(existing ? preview.paid : moneyInput(paymentAmount))}</dd></div></dl><div className="order-preview-total"><span>Total por cobrar</span><strong>{formatCOP(preview.collectible)}</strong><small>Saldo {existing ? 'pendiente' : 'tras abono'}: {formatCOP(preview.balance)}</small></div><Button type="submit" disabled={saving || loadingProducts} className="order-save-button"><Save size={17} /> {saving ? 'Guardando…' : existing ? 'Guardar cambios' : 'Guardar orden de trabajo'}</Button><Link className="btn btn-ghost order-cancel-button" onClick={() => { if (existing) pageMemory.forget(`/orders/${existing.id}/edit`); }} to={existing ? `/orders/${existing.id}` : '/orders'}>Cancelar</Link></div></Card><div className="order-form-note"><Info size={18} /><p>{existing ? 'Administración puede corregir productos, materiales, responsables e importes en cualquier etapa. Se conservan el trabajo registrado y la trazabilidad.' : 'La OT se crea directamente. Las actividades de cada producto se enviarán a sus áreas; Diseño precede a Impresión cuando ambas aplican.'}</p></div></aside>
    </form>
  </div>;
}
