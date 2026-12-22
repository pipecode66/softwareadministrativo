import type { Client, OrderAction, OrderActivity, OrderInput, OrderProduct, OrderProductInput, PaymentMethod, ProductMaterial, Role, User, WorkOrder } from '../domain/types';
import type { ReceivableItem, ReceivableQuery } from '../domain/receivables';

export const usingApi = import.meta.env.VITE_USE_API !== 'false';
const API = '/api/v1';

export class ApiRequestError extends Error {
  constructor(public status: number, public code: string, message: string, public field?: string) {
    super(message);
    this.name = 'ApiRequestError';
  }
}

export interface SessionUser extends User {
  mustChangePassword: boolean;
}

interface ErrorPayload { code?: string; message?: string; field?: string }
interface SessionResponse { user: SessionUser; csrfToken: string }
interface UserResponse { user: SessionUser }
interface UsersListResponse { items: SessionUser[]; page: number; pageSize: number; total: number }

let csrfToken = '';
let sessionRevision = 0;

export function forgetApiSession(): void { sessionRevision += 1; csrfToken = ''; }

function asUser(value: SessionUser): SessionUser {
  return {
    id: value.id, name: value.name, email: value.email, role: value.role, active: value.active,
    mustChangePassword: Boolean(value.mustChangePassword),
  };
}

export async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const method = (init.method || 'GET').toUpperCase();
  const headers = new Headers(init.headers);
  headers.set('Accept', 'application/json');
  if (init.body !== undefined) headers.set('Content-Type', 'application/json');
  if (csrfToken && method !== 'GET' && method !== 'HEAD') headers.set('X-CSRF-Token', csrfToken);
  let response: Response;
  try {
    response = await fetch(`${API}${path}`, { ...init, method, credentials: 'include', headers });
  } catch {
    throw new ApiRequestError(0, 'NETWORK', 'No hay conexión con el servidor. Comprueba que la API esté en marcha.');
  }
  if (response.status === 204) return undefined as T;
  const text = await response.text();
  let body: Record<string, unknown> = {};
  if (text) {
    try { body = JSON.parse(text) as Record<string, unknown>; }
    catch { throw new ApiRequestError(response.status, 'INVALID_RESPONSE', 'El servidor devolvió una respuesta ilegible.'); }
  }
  if (!response.ok) {
    const error = (body.error ?? body) as ErrorPayload;
    throw new ApiRequestError(response.status, error.code || 'REQUEST_FAILED', error.message || 'No se pudo completar la solicitud.', error.field);
  }
  return body as T;
}

export async function apiLogin(email: string, password: string): Promise<SessionUser> {
  const revision = ++sessionRevision;
  const body = await request<SessionResponse>('/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) });
  if (revision === sessionRevision) csrfToken = body.csrfToken;
  return asUser(body.user);
}

export async function apiSession(): Promise<SessionUser | null> {
  const revision = sessionRevision;
  try {
    const body = await request<SessionResponse>('/auth/session');
    if (revision === sessionRevision) csrfToken = body.csrfToken;
    return asUser(body.user);
  } catch (error) {
    if (error instanceof ApiRequestError && error.status === 401) {
      if (revision === sessionRevision) csrfToken = '';
      return null;
    }
    throw error;
  }
}

export async function apiLogout(): Promise<void> {
  const revision = ++sessionRevision;
  try { await request<void>('/auth/logout', { method: 'POST', body: '{}' }); }
  catch (error) {
    // An expired/revoked session is already signed out; network failures are not.
    if (!(error instanceof ApiRequestError && error.status === 401)) throw error;
  }
  if (revision === sessionRevision) csrfToken = '';
}

export async function apiChangePassword(currentPassword: string, newPassword: string): Promise<SessionUser> {
  const revision = ++sessionRevision;
  const body = await request<SessionResponse>('/auth/password', {
    method: 'POST', body: JSON.stringify({ currentPassword, newPassword }),
  });
  if (revision === sessionRevision) csrfToken = body.csrfToken;
  return asUser(body.user);
}

export async function apiListUsers(query = ''): Promise<SessionUser[]> {
  const items: SessionUser[] = [];
  let total = 1;
  for (let page = 1; (page - 1) * 100 < total; page++) {
    const params = new URLSearchParams({ page: String(page), pageSize: '100' });
    if (query.trim()) params.set('q', query.trim());
    const body = await request<UsersListResponse>(`/users?${params}`);
    items.push(...body.items.map(asUser));
    total = body.total;
    if (!body.items.length) break;
  }
  return [...new Map(items.map(item => [item.id, item])).values()];
}

export async function apiCreateUser(input: { name: string; email: string; role: Role; active: boolean; password: string }): Promise<SessionUser> {
  const body = await request<UserResponse>('/users', { method: 'POST', body: JSON.stringify(input) });
  return asUser(body.user);
}

export async function apiUpdateUser(id: string, input: { name?: string; email?: string; role?: Role; active?: boolean }): Promise<SessionUser> {
  const body = await request<UserResponse>(`/users/${id}`, { method: 'PATCH', body: JSON.stringify(input) });
  return asUser(body.user);
}

export async function apiDeleteUser(id: string): Promise<void> {
  await request<void>(`/users/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export async function apiResetPassword(id: string, password: string): Promise<void> {
  await request<void>(`/users/${id}/password`, { method: 'POST', body: JSON.stringify({ password }) });
}

export async function apiListClients(): Promise<Client[]> {
  const items: Client[] = [];
  let total = 1;
  for (let page = 1; (page - 1) * 100 < total; page++) {
    const body = await request<{ items: Client[]; total: number }>(`/clients?page=${page}&pageSize=100`);
    items.push(...body.items);
    total = body.total;
    if (!body.items.length) break;
  }
  return [...new Map(items.map(item => [item.id, item])).values()];
}

export async function apiSaveClient(input: Pick<Client, 'name' | 'identification' | 'phone' | 'specialPayment'>, id?: string): Promise<Client> {
  const body = await request<{ client: Client }>(id ? `/clients/${encodeURIComponent(id)}` : '/clients', {
    method: id ? 'PATCH' : 'POST', body: JSON.stringify(input),
  });
  return body.client;
}
export function apiDeleteClient(id: string): Promise<void> {
  return request<void>(`/clients/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

type RestrictedOrder = Omit<WorkOrder, 'value' | 'reteFuente' | 'reteIva' | 'ica' | 'payments'> & Partial<Pick<WorkOrder, 'value' | 'reteFuente' | 'reteIva' | 'ica' | 'payments'>>;
function asOrder(order: RestrictedOrder): WorkOrder {
  // Production roles never receive financial data. Zero defaults only support
  // the existing shared UI model; those roles must not display financial views.
  return { ...order, serverVisible: true, value: order.value ?? 0, reteFuente: order.reteFuente ?? 0, reteIva: order.reteIva ?? 0, ica: order.ica ?? 0, payments: order.payments ?? [] };
}
function orderFields(input: OrderInput) {
  return { clientId: input.clientId, description: input.description, value: input.value,
    documentType: input.documentType, category: input.category, route: input.route,
    requiresInstallation: input.requiresInstallation, printing: input.printing,
    ...(input.documentType === 'FACT' ? {
      reteFuente: input.reteFuente, reteIva: input.reteIva, ica: input.ica,
    } : { reteFuente: 0, reteIva: 0, ica: 0 }) };
}
function productFields(products: OrderProductInput[] | undefined) {
  return products?.map(product => ({ ...(product.id ? { id: product.id } : {}), description: product.description, quantity: product.quantity,
    unitValue: product.unitValue,
    materials: product.materials.map(material => ({ material: material.material, length: material.length, width: material.width })),
    activities: product.activities.map(activity => ({ area: activity.area,
      ...(activity.area === 'PRINTING' ? { printingType: activity.printingType ?? 'PRINT' } : {}),
      ...(activity.area === 'PRINTING' && activity.laserMinutes != null ? { laserMinutes: activity.laserMinutes } : {}),
      ...(activity.assignedUserId ? { assignedUserId: activity.assignedUserId } : {}) })),
  }));
}
export async function apiListOrders(): Promise<{ orders: WorkOrder[]; clients: Client[] }> {
  const items: WorkOrder[] = [], clients: Client[] = [];
  let total = 1;
  for (let page = 1; (page - 1) * 100 < total; page++) {
    const body = await request<{ items: RestrictedOrder[]; clients: Client[]; total: number }>(`/orders?page=${page}&pageSize=100`);
    items.push(...body.items.map(asOrder)); clients.push(...body.clients);
    total = body.total;
    if (!body.items.length) break;
  }
  return { orders: [...new Map(items.map(item => [item.id, item])).values()], clients: [...new Map(clients.map(item => [item.id, item])).values()] };
}
export interface ClientOrderHistoryPage {
  items: WorkOrder[]; page: number; pageSize: number; hasMore: boolean;
  total?: number;
  summary?: { orders: number; received: number; balance: number };
}
export async function apiClientOrderHistory(clientId: string, page = 1, pageSize = 100): Promise<ClientOrderHistoryPage> {
  const body = await request<Omit<ClientOrderHistoryPage, 'items'> & { items: RestrictedOrder[] }>(
    `/clients/${encodeURIComponent(clientId)}/orders?${queryString({ page, pageSize })}`,
  );
  return { ...body, items: body.items.map(asOrder) };
}
export async function apiCreateOrder(input: OrderInput, requestId: string): Promise<WorkOrder> {
  const body = await request<{ order: RestrictedOrder }>('/orders', { method: 'POST', body: JSON.stringify({ ...orderFields(input),
    ...(input.initialPayment ? { initialPayment: input.initialPayment } : {}),
    ...(input.products ? { products: productFields(input.products) } : {}), requestId }) });
  return asOrder(body.order);
}
async function patchOrder(id: string, input: OrderInput, expectedVersion: number): Promise<WorkOrder> {
  const body = await request<{ order: RestrictedOrder }>(`/orders/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify({ ...orderFields(input),
    ...(input.products ? { products: productFields(input.products) } : {}),
    ...(input.documentType === 'FACT' && input.invoiceReference !== undefined ? { invoiceReference: input.invoiceReference } : {}),
    expectedVersion }) });
  return asOrder(body.order);
}
export type NewPayment = { date: string; amount: number; method: Exclude<PaymentMethod, 'LEGACY'> };
export type PaymentCorrection = { date: string; amount: number; method: PaymentMethod };
// Reapply only the fields edited in this form to the latest server snapshot.
function reapplyOrderEdit(original: WorkOrder, input: OrderInput, current: WorkOrder): OrderInput {
  const merged = { ...input };
  function retain<K extends keyof OrderInput & keyof WorkOrder>(field: K) {
    if (JSON.stringify(original[field] ?? null) === JSON.stringify(input[field] ?? null)) {
      Object.assign(merged, { [field]: current[field] });
    }
  }
  retain('clientId'); retain('category'); retain('requiresInstallation');
  if (input.documentType === original.documentType) {
    retain('documentType'); retain('invoiceReference');
    retain('reteFuente'); retain('reteIva'); retain('ica');
  }
  if (!input.products) {
    retain('description'); retain('value'); retain('route'); retain('printing');
    return merged;
  }
  const normalizeProducts = (rows: OrderProduct[]) => productFields(rows.map(product => ({
    ...product, unitValue: product.unitValue ?? 0,
  })))!;
  const before = normalizeProducts(original.products ?? []);
  const edited = productFields(input.products)!;
  const latest = normalizeProducts(current.products ?? []);
  const products: OrderProductInput[] = [];
  for (const product of latest) {
    const initial = before.find(row => row.id === product.id);
    if (!initial) { products.push(product); continue; }
    const change = edited.find(row => row.id === product.id);
    if (!change) continue; // Removed intentionally in this form.
    for (const key of ['description','quantity','unitValue','materials','activities'] as const) {
      if (JSON.stringify(change[key]) !== JSON.stringify(initial[key])) Object.assign(product, { [key]: change[key] });
    }
    products.push(product);
  }
  for (const product of edited) {
    if (!product.id) products.push(product);
    else if (!latest.some(row => row.id === product.id) &&
      JSON.stringify(product) !== JSON.stringify(before.find(row => row.id === product.id))) {
      throw new Error(`El producto «${product.description}» fue retirado de la OT mientras lo editabas.`);
    }
  }
  merged.products = products;
  merged.description = products.map((product,index) => `${index+1}. ${product.description}`).join('\n');
  merged.value = products.reduce((sum,product) => {
    const printing = product.activities.find(activity => activity.area === 'PRINTING');
    const completed = current.products?.find(row => row.id === product.id)?.activities
      .some(activity => activity.area === 'PRINTING' && activity.status === 'COMPLETED');
    const laser = completed && printing?.printingType === 'LASER' ? (printing.laserMinutes ?? 0) * 1000 : 0;
    return sum + product.quantity * product.unitValue + laser;
  },0);
  const areas = new Set(products.flatMap(product => product.activities.map(activity => activity.area)));
  const printing = areas.has('PRINTING'), workshop = areas.has('WORKSHOP');
  if (areas.has('EXTERNAL')) merged.route = printing || workshop ? 'MULTI_AREA' : 'EXTERNO';
  else if (printing) merged.route = workshop ? 'PRINT_WORKSHOP' : 'PRINT_ONLY';
  else merged.route = workshop ? 'WORKSHOP_ONLY' : 'MULTI_AREA';
  return merged;
}

export async function apiUpdateOrder(id: string, input: OrderInput, original: WorkOrder): Promise<WorkOrder> {
  const session = sessionRevision;
  let version = original.version ?? 1;
  let changes = input;
  for (let attempt = 0; ; attempt++) {
    try { return await patchOrder(id, changes, version); }
    catch (error) {
      if (!(error instanceof ApiRequestError) || error.code !== 'ORDER_EDIT_RETRY' || attempt >= 3) throw error;
    }
    const { order } = await request<{ order: RestrictedOrder }>(`/orders/${encodeURIComponent(id)}`);
    const current = asOrder(order);
    if (input.products) current.products = (await apiWorkOrder(id)).products;
    if (session !== sessionRevision) throw new Error('La sesión cambió durante el guardado.');
    changes = reapplyOrderEdit(original, input, current);
    version = current.version!;
  }
}

export async function apiCorrectPayment(orderId: string, paymentId: string, payment: PaymentCorrection, expectedVersion: number): Promise<WorkOrder> {
  const body = await request<{ order: RestrictedOrder }>(`/orders/${encodeURIComponent(orderId)}/payments/${encodeURIComponent(paymentId)}`, {
    method: 'PATCH', body: JSON.stringify({ ...payment, expectedVersion }),
  });
  return asOrder(body.order);
}
export async function apiDeletePayment(orderId: string, paymentId: string, expectedVersion: number): Promise<WorkOrder> {
  const body = await request<{ order: RestrictedOrder }>(`/orders/${encodeURIComponent(orderId)}/payments/${encodeURIComponent(paymentId)}`, {
    method: 'DELETE', body: JSON.stringify({ expectedVersion }),
  });
  return asOrder(body.order);
}
export async function apiAddPayment(id: string, payment: NewPayment, requestId: string): Promise<WorkOrder> {
  const body = await request<{ order: RestrictedOrder }>(`/orders/${encodeURIComponent(id)}/payments`, { method: 'POST', body: JSON.stringify({ ...payment, requestId }) });
  return asOrder(body.order);
}
export interface BulkPaymentResult { batchId: string; clientId: string; amount: number; allocations: Array<{ orderId: string; amount: number }>; remaining: number; replayed: boolean }
export function apiBulkPayment(input: { clientId: string; selectedOrderIds: string[] } & NewPayment, requestId: string): Promise<BulkPaymentResult> {
  return request<BulkPaymentResult>('/orders/bulk-payments', { method: 'POST', body: JSON.stringify({ ...input, requestId }) });
}
export async function apiTransitionOrder(id: string, action: OrderAction, expectedVersion: number, details?: { date?: string; note?: string; receivedByWorkshop?: string; workshopNotes?: string }): Promise<WorkOrder> {
  const body = await request<{ order: RestrictedOrder }>(`/orders/${encodeURIComponent(id)}/transitions`, { method: 'POST', body: JSON.stringify({ action, expectedVersion, ...details }) });
  return asOrder(body.order);
}
export function apiWorkOrder(id: string): Promise<{ products: OrderProduct[] }> {
  return request<{ products: OrderProduct[] }>(`/work/orders/${encodeURIComponent(id)}`);
}
export function apiListActivities(query: { orderId?: string; area?: import('../domain/types').WorkArea; page?: number; pageSize?: number } = {}) {
  return request<{ items: OrderActivity[]; page: number; pageSize: number; total: number }>(`/work/activities?${queryString(query)}`);
}
export function apiWorkQueue(query: { area: import('../domain/types').WorkArea; page?: number; pageSize?: number }) {
  return request<{ items: import('../domain/types').WorkQueueOrder[]; page: number; pageSize: number; total: number }>(`/work/queue?${queryString(query)}`);
}
export function apiDesignerLoad() {
  return request<{ items: Array<{ id: string; name: string; pending: number; inProgress: number; total: number }>; unassigned: number }>('/work/designers/load');
}
export function apiDesignerOptions() {
  return request<{ items: Array<{ id: string; name: string }> }>('/work/designers/options');
}
export function apiChangeActivity(id: string, action: 'start' | 'complete' | 'assign', details?: { assignedUserId?: string; receivedByWorkshop?: string; workshopNotes?: string }) {
  return request<{ activity: OrderActivity }>(`/work/activities/${encodeURIComponent(id)}/${action}`, {
    method: action === 'assign' ? 'PATCH' : 'POST', body: JSON.stringify(details ?? {}),
  }).then(result => result.activity);
}

export interface OrderDraftRecord<T = unknown> { payload: T; createdAt: string; updatedAt: string }
export function apiOrderDraft<T = unknown>(): Promise<{ draft: OrderDraftRecord<T> | null }> {
  return request<{ draft: OrderDraftRecord<T> | null }>('/orders/draft');
}
export function apiSaveOrderDraft<T>(payload: T): Promise<{ draft: OrderDraftRecord<T> }> {
  return request<{ draft: OrderDraftRecord<T> }>('/orders/draft', { method: 'PUT', body: JSON.stringify({ payload }) });
}
export function apiDeleteOrderDraft(): Promise<void> {
  return request<void>('/orders/draft', { method: 'DELETE' });
}
export function apiSaveLaserMinutes(id: string, minutes: number): Promise<OrderActivity> {
  return request<{ activity: OrderActivity }>(`/work/activities/${encodeURIComponent(id)}/laser`, {
    method: 'PATCH', body: JSON.stringify({ minutes }),
  }).then(result => result.activity);
}
export function apiUpdateDesignDetails(id: string, input: { description?: string; materials?: Array<Pick<ProductMaterial, 'material' | 'length' | 'width'>> }): Promise<OrderActivity> {
  return request<{ activity: OrderActivity }>(`/work/activities/${encodeURIComponent(id)}/design-details`, {
    method: 'PATCH', body: JSON.stringify(input),
  }).then(result => result.activity);
}

export interface AuditChange { label: string; before?: string | number | boolean | null; after?: string | number | boolean | null; sensitive?: boolean }
export interface AuditEvent {
  id: string; orderId: string; orderNumber: number; action: string;
  actor: { id: string; name: string; role: import('../domain/types').Role };
  fromStatus: string | null; toStatus: string; occurredAt: string;
  details: { summary?: string; changes: AuditChange[] };
}
export function apiHistory(query: { page?: number; pageSize?: number; orderId?: string } = {}) {
  return request<{ items: AuditEvent[]; page: number; pageSize: number; total: number }>(`/history?${queryString(query)}`);
}

export interface SalesReport {
  from: string; to: string; groupBy: 'day' | 'month';
  totals: { count: number; base: number; salesNet: number; factBase: number; iva: number; factGross: number; factGrossAtCutoff: number; reteFuente: number; reteIva: number; ica: number; retentions: number; pendingRetentions: number; portfolioAtCutoff: number; portfolioAtCutoffWithIva: number; collectible: number; collectibleWithoutIva: number; received: number; balance: number; balanceWithIva: number; balanceRem: number; balanceFact: number; balanceWithoutIva: number; ivaDue: number };
  categories: Array<{ category: string; count: number; base: number; salesNet: number; factBase: number; iva: number; factGross: number; reteFuente: number; reteIva: number; ica: number; retentions: number; collectible: number; received: number; balance: number; balanceWithoutIva: number; portfolioAtCutoff: number; portfolioAtCutoffWithIva: number; ivaDue: number }>;
  documents: Array<{ documentType: 'REM' | 'FACT'; count: number; base: number; factBase: number; iva: number; gross: number; reteFuente: number; reteIva: number; ica: number; retentions: number; collectible: number }>;
  timeline: Array<{ period: string; count: number; base: number; salesNet: number; factBase: number; iva: number; factGross: number; reteFuente: number; reteIva: number; ica: number; retentions: number; collectible: number; received: number }>;
}
export interface PortfolioReport {
  cutoff: string; page: number; pageSize: number; total: number; totalBalance: number; totalBalanceWithIva: number; totalBalanceRem: number; totalBalanceFact: number; totalBalanceWithoutIva: number; ivaDue: number; totalPaid: number; totalCollectible: number; totalCollectibleWithoutIva: number;
  certificates: { statusAsOf: 'current'; reteFuente: number; reteIva: number; ica: number };
  clients: Array<{ clientId: string; clientName: string; count: number; balance: number; balanceWithoutIva: number; ivaDue: number; paid: number; collectible: number; collectibleWithoutIva: number }>;
  items: Array<{ order: { id: string; number: number; clientId: string; status: string; createdAt: string; closedAt?: string; documentType: 'REM' | 'FACT'; financialRule: 'LEGACY' | 'NEW' }; clientName: string; balance: number; balanceWithoutIva: number; ivaDue: number; paid: number; collectible: number; collectibleWithoutIva: number; iva: number; reteFuente: number; reteIva: number; ica: number; pendingReteFuente: number; pendingReteIva: number; pendingIca: number; certificates: { reteFuente: boolean; reteIva: boolean; ica: boolean } }>;
}
export interface CertificateReport {
  cutoff: string; certificateStatusAsOf: 'current'; page: number; pageSize: number; total: number;
  pendingReteFuente: number; pendingReteIva: number; pendingIca: number;
  items: Array<{ orderId: string; number: number; clientId: string; clientName: string; documentType: 'FACT'; financialRule: 'LEGACY' | 'NEW'; createdAt: string; version: number; reteFuente: number; reteIva: number; ica: number; pendingReteFuente: number; pendingReteIva: number; pendingIca: number; iva: number; collectible: number; collectibleWithoutIva: number; paid: number; balance: number; balanceWithoutIva: number; certificates: { reteFuente: boolean; reteIva: boolean; ica: boolean } }>;
}
export interface MaterialReport {
  from: string; to: string; groupBy: 'day' | 'month'; totalOrders: number; totalM2: number;
  materials: Array<{ material: string; count: number; m2: number }>;
  timeline: Array<{ period: string; count: number; m2: number }>;
}
function queryString(values: Record<string, string | number | undefined>): string {
  const params = new URLSearchParams();
  Object.entries(values).forEach(([key, value]) => { if (value !== undefined) params.set(key, String(value)); });
  return params.toString();
}
export function apiSalesReport(query: { from: string; to: string; groupBy?: 'day' | 'month'; category?: string; documentType?: 'REM' | 'FACT' }): Promise<SalesReport> {
  return request<SalesReport>(`/reports/sales?${queryString(query)}`);
}
export function apiPortfolioReport(query: { cutoff: string; page?: number; pageSize?: number; category?: string; documentType?: 'REM' | 'FACT' }): Promise<PortfolioReport> {
  return request<PortfolioReport>(`/reports/portfolio?${queryString(query)}`);
}
export function apiCertificateReport(query: { cutoff: string; page?: number; pageSize?: number; category?: string; documentType?: 'REM' | 'FACT' }): Promise<CertificateReport> {
  return request<CertificateReport>(`/reports/certificates?${queryString(query)}`);
}
export interface ReceivableReport {
  cutoff: string; metric: ReceivableQuery['metric']; page: number; pageSize: number;
  total: number; totalAmount: number; items: ReceivableItem[];
}
export function apiReceivables(query: ReceivableQuery & { page?: number; pageSize?: number }): Promise<ReceivableReport> {
  return request<ReceivableReport>(`/reports/receivables?${queryString({ ...query })}`);
}
export function apiSetCertificates(input: { orderId: string; expectedVersion: number; certificates: { reteFuente: boolean; reteIva: boolean; ica: boolean } }): Promise<{ orderId: string; version: number; certificates: { reteFuente: boolean; reteIva: boolean; ica: boolean } }> {
  return request('/reports/certificates', { method: 'POST', body: JSON.stringify(input) });
}
export function apiMaterialReport(query: { from: string; to: string; groupBy?: 'day' | 'month'; material?: string }): Promise<MaterialReport> {
  return request<MaterialReport>(`/reports/materials?${queryString(query)}`);
}
