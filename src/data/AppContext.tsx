import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { CheckCircle2, CircleAlert, X } from 'lucide-react';
import type { AppData, Client, OrderAction, OrderInput, User, WorkOrder } from '../domain/types';
import { createWorkOrder, deleteWorkOrderPayment, editWorkOrder, recordPayment, transitionWorkOrder, validateClient } from '../domain/service';
import { financials, isAdmin, ROLE_LABELS } from '../domain/utils';
import {
  apiAddPayment, apiCorrectPayment, apiDeletePayment, apiBulkPayment, apiCertificateReport, apiSetCertificates, apiChangePassword, apiCreateOrder, apiCreateUser, apiDeleteUser, apiDeleteClient, apiListClients, apiListOrders, apiListUsers, apiLogin, apiLogout, apiResetPassword,
  apiMaterialReport, apiPortfolioReport, apiSalesReport, apiSaveClient, apiSession, apiTransitionOrder, apiUpdateOrder, apiUpdateUser,
  ApiRequestError, forgetApiSession, usingApi,
} from './api';
import type { BulkPaymentResult, CertificateReport, MaterialReport, NewPayment, PaymentCorrection, PortfolioReport, SalesReport } from './api';
import { orderArrivalMessages } from './orderNotifications';
import { request } from './api';
import { pollVisible } from './poll';
import { LOCAL_REVIEW_PASSWORD } from './seed';
import { parseData, readData, SESSION_KEY, STORAGE_KEY, writeData } from './repository';

type ClientInput = Pick<Client, 'name' | 'identification' | 'phone' | 'specialPayment'>;
export type UserInput = Pick<User, 'name' | 'email' | 'role' | 'active'> & { password?: string };
function preserveCreator(current: WorkOrder, updated: WorkOrder): WorkOrder {
  return { ...updated, creatorName: updated.creatorName ?? current.creatorName, creatorRole: updated.creatorRole ?? current.creatorRole,
    isComposite: updated.isComposite ?? current.isComposite };
}
interface AppContextValue {
  data: AppData; user: User | null; accounts: User[]; sessionReady: boolean; usingApi: boolean;
  dataLoading: boolean; dataError: string; refreshData: () => Promise<void>;
  loadSalesReport: (query: Parameters<typeof apiSalesReport>[0]) => Promise<SalesReport>;
  loadPortfolioReport: (query: Parameters<typeof apiPortfolioReport>[0]) => Promise<PortfolioReport>;
  loadCertificateReport: (query: Parameters<typeof apiCertificateReport>[0]) => Promise<CertificateReport>;
  loadMaterialReport: (query: Parameters<typeof apiMaterialReport>[0]) => Promise<MaterialReport>;
  setCertificates: (orderId: string, expectedVersion: number, certificates: { reteFuente: boolean; reteIva: boolean; ica: boolean }) => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<void>;
  createOrder: (input: OrderInput) => Promise<WorkOrder>; updateOrder: (id: string, input: OrderInput, original?: WorkOrder) => Promise<void>;
  correctPayment: (orderId: string, paymentId: string, payment: PaymentCorrection, expectedVersion: number) => Promise<void>;
  deletePayment: (orderId: string, paymentId: string, expectedVersion: number) => Promise<void>;
  addPayment: (id: string, payment: NewPayment) => Promise<void>;
  bulkPayment: (input: { clientId: string; selectedOrderIds: string[] } & NewPayment, requestId: string) => Promise<BulkPaymentResult>;
  transitionOrder: (id: string, action: OrderAction, details?: { date?: string; note?: string; receivedByWorkshop?: string; workshopNotes?: string }) => Promise<void>;
  saveClient: (input: ClientInput, id?: string) => Promise<Client>;
  deleteClient: (id: string) => Promise<void>;
  saveUser: (input: UserInput, id?: string) => Promise<User>;
  deleteUser: (id: string) => Promise<void>;
  resetPassword: (id: string, password: string) => Promise<void>;
  refreshAccounts: () => Promise<void>;
  toast: (message: string, type?: 'success' | 'error') => void;
}
const AppContext = createContext<AppContextValue | null>(null);
function emptyData(): AppData { return { version: 1, users: [], clients: [], orders: [] }; }
export function AppProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<AppData>(() => usingApi ? emptyData() : readData());
  const dataRef = useRef(data);
  const [userId, setUserId] = useState(() => usingApi ? null : sessionStorage.getItem(SESSION_KEY));
  const [sessionUser, setSessionUser] = useState<User | null>(null);
  const sessionRef = useRef<User | null>(null);
  const sessionEpoch = useRef(0);
  const orderNotificationsReady = useRef(false);
  const [accounts, setAccounts] = useState<User[]>([]);
  const [sessionReady, setSessionReady] = useState(!usingApi);
  const [dataLoading, setDataLoading] = useState(false);
  const [dataError, setDataError] = useState('');
  const [messages, setMessages] = useState<{ id: number; message: string; type: 'success' | 'error' }[]>([]);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const localUser = data.users.find(u => u.id === userId && u.active && !u.deletedAt) || null;
  const user = usingApi ? sessionUser : localUser;
  function toast(message: string, type: 'success' | 'error' = 'success') {
    const id = Date.now() + Math.random();
    setMessages(current => [...current.slice(-2), { id, message, type }]);
    timers.current.push(setTimeout(() => setMessages(current => current.filter(item => item.id !== id)), 6000));
  }
  useEffect(() => {
    function receive(event: StorageEvent) {
      if (usingApi) return;
      if (event.key === STORAGE_KEY && event.newValue) {
        try { const next = parseData(event.newValue); dataRef.current = next; setData(next); }
        catch { toast('No se pudieron actualizar los datos de otra pestaña.', 'error'); }
      }
    }
    window.addEventListener('storage', receive);
    return () => { window.removeEventListener('storage', receive); timers.current.forEach(clearTimeout); };
  }, []);
  useEffect(() => {
    if (!usingApi) { setAccounts(data.users.filter(account => !account.deletedAt)); return; }
    const epoch = ++sessionEpoch.current;
    (async () => {
      try {
        const current = await apiSession();
        if (epoch !== sessionEpoch.current) return;
        acceptSession(current);
      } catch (error) {
        if (epoch === sessionEpoch.current) setDataError(error instanceof Error ? error.message : 'No se pudo restaurar la sesión.');
      } finally {
        if (epoch === sessionEpoch.current) setSessionReady(true);
      }
    })();
    return () => { sessionEpoch.current += 1; };
  }, []);
  useEffect(() => {
    if (!usingApi || !sessionUser || sessionUser.mustChangePassword) return;
    if (['INSTALADOR', 'ADMIN_INSTALADORES'].includes(sessionUser.role)) {
      void refreshData().catch(() => {});
      return;
    }
    let active = true, loading = false;
    let previous: string | undefined;
    async function sync() {
      if (loading) return;
      loading = true;
      try {
        // Read before fetching so a concurrent change is picked up on the next check.
        const marker = await remote(() => request<{ revision: string }>('/revision')).catch(() => null);
        if (!active || (marker?.revision && marker.revision === previous)) return;
        await refreshData();
        previous = marker?.revision;
      } catch { previous = undefined; } finally { loading = false; }
    }
    void sync();
    const stop = pollVisible(sync, 10000);
    return () => { active = false; stop(); };
  }, [sessionUser?.id, sessionUser?.role, sessionUser?.mustChangePassword]);
  function replaceData(next: AppData) { dataRef.current = next; setData(next); }
  function acceptSession(current: User | null) {
    if (current?.id !== sessionRef.current?.id) {
      replaceData(emptyData());
      orderNotificationsReady.current = false;
    }
    sessionRef.current = current;
    setSessionUser(current);
    setAccounts(current ? [current] : []);
    setDataError('');
  }
  async function remote<T>(run: () => Promise<T>): Promise<T> {
    const epoch = sessionEpoch.current;
    try { return await run(); }
    catch (error) {
      if (epoch === sessionEpoch.current && error instanceof ApiRequestError && error.status === 401) {
        sessionEpoch.current += 1; forgetApiSession(); acceptSession(null);
      }
      throw error;
    }
  }
  function requireLocalOrders() {
    if (usingApi) throw new Error('Las órdenes, pagos y etapas productivas todavía no están conectados al servidor. No se guardaron cambios locales.');
  }
  function latest() {
    if (usingApi) throw new Error('Los datos de revisión local no se utilizan en una sesión del servidor.');
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? parseData(raw) : dataRef.current;
  }
  function actor(current: AppData): User {
    if (usingApi) {
      if (!sessionUser?.active) throw new Error('Tu sesión ya no está disponible. Ingresa de nuevo.');
      return sessionUser;
    }
    const result = current.users.find(u => u.id === userId && u.active);
    if (!result) throw new Error('Tu sesión ya no está disponible. Ingresa de nuevo.');
    return result;
  }
  function commit(next: AppData) { writeData(next); dataRef.current = next; setData(next); }
  function modifyOrder(id: string, fn: (order: WorkOrder, current: AppData, actor: User) => WorkOrder) {
    requireLocalOrders();
    const current = latest();
    const order = current.orders.find(o => o.id === id);
    if (!order) throw new Error('No encontramos esta orden.');
    const next = fn(order, current, actor(current));
    commit({ ...current, orders: current.orders.map(o => o.id === id ? next : o) });
  }
  async function refreshAccounts() {
    if (!usingApi) { setAccounts(latest().users.filter(account => !account.deletedAt)); return; }
    const current = sessionRef.current, epoch = sessionEpoch.current;
    if (current?.role !== 'ADMINMASTER' || current.mustChangePassword) return;
    const next = await remote(() => apiListUsers());
    if (epoch !== sessionEpoch.current) return;
    setAccounts(next);
    replaceData({ ...dataRef.current, users: next });
  }
  async function refreshData() {
    if (!usingApi) { replaceData(latest()); return; }
    const current = sessionRef.current, epoch = sessionEpoch.current;
    if (!current || current.mustChangePassword) return;
    setDataLoading(true); setDataError('');
    try {
      const [users, clients, remoteOrders] = await remote(() => Promise.all([
        current.role === 'ADMINMASTER' ? apiListUsers() : Promise.resolve([current]),
        isAdmin(current.role) || current.role === 'DISENO' || current.role === 'APOYO_COMERCIAL' ? apiListClients() : Promise.resolve([]),
        current.role === 'APOYO_COMERCIAL' || current.role === 'INSTALADOR' || current.role === 'ADMIN_INSTALADORES' ? Promise.resolve({ orders: [], clients: [] }) : apiListOrders(),
      ]));
      if (epoch !== sessionEpoch.current) return;
      const previousOrders = dataRef.current.orders;
      for (const message of orderArrivalMessages(
        current.role,
        previousOrders,
        remoteOrders.orders,
        orderNotificationsReady.current,
      )) toast(message);
      setAccounts(users);
      // A directory request started before deletion can finish after it.
      const deleted = dataRef.current.clients.filter(client => client.deletedAt);
      const historical = remoteOrders.clients.filter(client => client.deletedAt);
      const mergedClients = [...new Map([...remoteOrders.clients, ...clients, ...deleted, ...historical].map(client => [client.id, client])).values()];
      replaceData({ ...dataRef.current, users, clients: mergedClients, orders: remoteOrders.orders });
      orderNotificationsReady.current = true;
    } catch (error) {
      if (epoch === sessionEpoch.current) setDataError(error instanceof Error ? error.message : 'No se pudieron cargar los datos del servidor.');
      throw error;
    } finally { if (epoch === sessionEpoch.current) setDataLoading(false); }
  }
  const value: AppContextValue = {
    data, user, accounts: usingApi ? accounts : data.users.filter(account => !account.deletedAt), sessionReady, usingApi, dataLoading, dataError, refreshData, refreshAccounts,
    loadSalesReport: query => remote(() => apiSalesReport(query)),
    loadPortfolioReport: query => remote(() => apiPortfolioReport(query)),
    loadCertificateReport: query => remote(() => apiCertificateReport(query)),
    loadMaterialReport: query => remote(() => apiMaterialReport(query)), toast,
    async setCertificates(orderId, expectedVersion, certificates) {
      if (usingApi) {
        const result = await remote(() => apiSetCertificates({ orderId, expectedVersion, certificates }));
        replaceData({ ...dataRef.current, orders: dataRef.current.orders.map(order => order.id === orderId ? { ...order, version: result.version, certificates: result.certificates } : order) });
        return;
      }
      modifyOrder(orderId, (order, _current, account) => {
        if (!isAdmin(account.role)) throw new Error('Solo Administración puede registrar certificados.');
        if (order.documentType !== 'FACT') throw new Error('Los certificados corresponden a FACT.');
        if (order.version !== undefined && order.version !== expectedVersion) throw new Error('La orden cambió. Actualiza la página.');
        if ((certificates.reteFuente && order.reteFuente <= 0) || (certificates.reteIva && order.reteIva <= 0) || (certificates.ica && order.ica <= 0)) throw new Error('No se puede marcar un certificado sin retención.');
        return { ...order, certificates, version: (order.version ?? 1) + 1 };
      });
    },
    async login(email, password) {
      if (usingApi) {
        const epoch = ++sessionEpoch.current;
        const current = await apiLogin(email.trim(), password);
        if (epoch !== sessionEpoch.current) return;
        acceptSession(current); setSessionReady(true);
        return;
      }
      const current = latest();
      const account = current.users.find(u => u.email.toLowerCase() === email.trim().toLowerCase() && u.active);
      if (!account || password !== LOCAL_REVIEW_PASSWORD) throw new Error('Usuario o contraseña incorrectos.');
      sessionStorage.setItem(SESSION_KEY, account.id);
      dataRef.current = current; setData(current); setUserId(account.id);
    },
    async logout() {
      if (usingApi) {
        // Keep the session visible and retryable unless the server confirms logout.
        await apiLogout(); sessionEpoch.current += 1; acceptSession(null); setDataLoading(false);
      } else { setUserId(null); sessionStorage.removeItem(SESSION_KEY); }
    },
    async changePassword(currentPassword, newPassword) {
      if (!usingApi) throw new Error('El cambio de contraseña corresponde a la API.');
      const epoch = sessionEpoch.current;
      const current = await remote(() => apiChangePassword(currentPassword, newPassword));
      if (epoch !== sessionEpoch.current) return;
      acceptSession(current);
    },
    async createOrder(input) {
      if (usingApi) {
        const order = await remote(() => apiCreateOrder(input, crypto.randomUUID()));
        replaceData({ ...dataRef.current, orders: [...dataRef.current.orders, order] });
        return order;
      }
      requireLocalOrders();
      const current = latest();
      const order = createWorkOrder(current, actor(current), input);
      commit({ ...current, orders: [...current.orders, order] });
      return order;
    },
    async updateOrder(id, input, original) {
      if (usingApi) {
        const order = dataRef.current.orders.find(item => item.id === id);
        if (!order) throw new Error('No encontramos esta orden.');
        const epoch = sessionEpoch.current;
        const updated = await remote(() => apiUpdateOrder(id, input, original ?? order));
        if (epoch !== sessionEpoch.current) return;
        replaceData({ ...dataRef.current, orders: dataRef.current.orders.map(item => item.id === id ? preserveCreator(item, updated) : item) });
        return;
      }
      modifyOrder(id, (order, current, account) => editWorkOrder(current, account, order, input));
    },
    async correctPayment(orderId, paymentId, payment, expectedVersion) {
      if (usingApi) {
        const updated = await remote(() => apiCorrectPayment(orderId, paymentId, payment, expectedVersion));
        replaceData({ ...dataRef.current, orders:dataRef.current.orders.map(order => order.id === orderId ? preserveCreator(order, updated) : order) });
        return;
      }
      modifyOrder(orderId, (order, _current, account) => {
        if (!isAdmin(account.role)) throw new Error('Solo Administración puede corregir pagos.');
        if (!order.payments.some(item => item.id === paymentId)) throw new Error('No encontramos el pago.');
        if (!Number.isFinite(payment.amount) || payment.amount <= 0 || Math.round(payment.amount*100)/100 !== payment.amount) throw new Error('Ingresa un importe positivo con máximo dos decimales.');
        const updated = { ...order, payments:order.payments.map(item => item.id === paymentId ? { ...item, ...payment } : item) };
        if (financials(updated).balance < 0) throw new Error('Los pagos no pueden superar el total de la OT.');
        return updated;
      });
    },
    async deletePayment(orderId, paymentId, expectedVersion) {
      if (usingApi) {
        const updated = await remote(() => apiDeletePayment(orderId, paymentId, expectedVersion));
        replaceData({ ...dataRef.current, orders:dataRef.current.orders.map(order => order.id === orderId ? preserveCreator(order, updated) : order) });
        return;
      }
      modifyOrder(orderId, (order, _current, account) => deleteWorkOrderPayment(account, order, paymentId, expectedVersion));
    },
    async addPayment(id, payment) {
      if (usingApi) {
        const updated = await remote(() => apiAddPayment(id, payment, crypto.randomUUID()));
        replaceData({ ...dataRef.current, orders: dataRef.current.orders.map(item => item.id === id ? preserveCreator(item, updated) : item) });
        return;
      }
      modifyOrder(id, (order, _current, account) => recordPayment(account, order, payment));
    },
    async bulkPayment(input, requestId) {
      if (usingApi) {
        const result = await remote(() => apiBulkPayment(input, requestId));
        // The payment is already committed. A refresh failure must not invite a second charge.
        await refreshData().catch(() => { /* The visible data error offers a manual refresh. */ });
        return result;
      }
      const current = latest();
      const account = actor(current);
      if (!isAdmin(account.role)) throw new Error('Solo Administración puede registrar pagos.');
      const selected = [...new Set(input.selectedOrderIds)];
      if (!selected.length || selected.length !== input.selectedOrderIds.length) throw new Error('Selecciona órdenes sin repetir.');
      if (!Number.isFinite(input.amount) || input.amount <= 0 || Math.abs(input.amount * 100 - Math.round(input.amount * 100)) > 0.000001) throw new Error('Ingresa un pago válido con máximo dos decimales.');
      const chosen = selected.map(id => current.orders.find(order => order.id === id));
      if (chosen.some(order => !order || order.clientId !== input.clientId)) throw new Error('Selecciona órdenes de un solo cliente.');
      const sorted = (chosen as WorkOrder[]).map(order => ({ order, cents: Math.round(financials(order).balance * 100) })).sort((a, b) => a.cents - b.cents || a.order.number - b.order.number);
      if (sorted.some(item => item.cents <= 0)) throw new Error('Una OT seleccionada ya está pagada.');
      let remaining = Math.round(input.amount * 100);
      if (remaining > sorted.reduce((sum, item) => sum + item.cents, 0)) throw new Error('El pago supera el saldo seleccionado.');
      const updates = new Map<string, WorkOrder>();
      const allocations: BulkPaymentResult['allocations'] = [];
      for (const { order, cents } of sorted) {
        if (!remaining) break;
        const amount = Math.min(remaining, cents) / 100;
        updates.set(order.id, recordPayment(account, order, { date: input.date, amount, method: input.method }));
        allocations.push({ orderId: order.id, amount });
        remaining -= Math.round(amount * 100);
      }
      commit({ ...current, orders: current.orders.map(order => updates.get(order.id) ?? order) });
      return { batchId: crypto.randomUUID(), clientId: input.clientId, amount: input.amount, allocations, remaining: remaining / 100, replayed: false };
    },
    async transitionOrder(id, action, details) {
      if (usingApi) {
        const order = dataRef.current.orders.find(item => item.id === id);
        if (!order) throw new Error('No encontramos esta orden.');
        const updated = await remote(() => apiTransitionOrder(id, action, order.version ?? 1, details));
        replaceData({ ...dataRef.current, orders: dataRef.current.orders.map(item => item.id === id ? preserveCreator(item, updated) : item) });
        return;
      }
      modifyOrder(id, (order, _current, account) => transitionWorkOrder(account, order, action, details));
    },
    async saveClient(input, id) {
      if (usingApi) {
        const epoch = sessionEpoch.current;
        const client = await remote(() => apiSaveClient(input, id));
        if (epoch === sessionEpoch.current) {
          const current = dataRef.current;
          replaceData({ ...current, clients: current.clients.some(c => c.id === client.id) ? current.clients.map(c => c.id === client.id ? client : c) : [...current.clients, client] });
        }
        return client;
      }
      const current = latest();
      const role = actor(current).role;
      if (!['ADMINMASTER', 'ADMIN_GENERAL', 'DISENO'].includes(role) && !(role === 'APOYO_COMERCIAL' && !id)) throw new Error('Tu perfil no puede realizar esta operación con clientes.');
      validateClient(input);
      if (id && !current.clients.some(c => c.id === id && !c.deletedAt)) throw new Error('No encontramos este cliente.');
      const existing = current.clients.find(c => c.id === id);
      const client: Client = { id: id || crypto.randomUUID(), name: input.name.trim(), identification: input.identification.trim(), phone: input.phone.trim(), specialPayment: Boolean(input.specialPayment), createdAt: existing?.createdAt || new Date().toISOString() };
      commit({ ...current, clients: id ? current.clients.map(c => c.id === id ? client : c) : [...current.clients, client] });
      return client;
    },
    async deleteClient(id) {
      if (usingApi) {
        const epoch = sessionEpoch.current;
        await remote(() => apiDeleteClient(id));
        if (epoch !== sessionEpoch.current) return;
      }
      const current = usingApi ? dataRef.current : latest();
      if (!usingApi && !isAdmin(actor(current).role)) throw new Error('Solo Administración puede eliminar clientes.');
      const clients = current.clients.map(client => client.id === id ? { ...client, deletedAt: new Date().toISOString() } : client);
      if (usingApi) replaceData({ ...current, clients });
      else commit({ ...current, clients });
    },
    async saveUser(input, id) {
      if (usingApi) {
        if (!sessionUser || sessionUser.role !== 'ADMINMASTER') throw new Error('Solo Adminmaster puede gestionar usuarios.');
        const epoch = sessionEpoch.current;
        const payload = { name: input.name.trim(), email: input.email.trim().toLowerCase(), role: input.role, active: input.active };
        const saved = await remote(() => id ? apiUpdateUser(id, payload) : apiCreateUser({ ...payload, password: input.password || '' }));
        if (epoch !== sessionEpoch.current) return saved;
        const next = accounts.some(u => u.id === saved.id) ? accounts.map(u => u.id === saved.id ? saved : u) : [...accounts, saved];
        setAccounts(next); replaceData({ ...dataRef.current, users: next });
        if (saved.id === sessionRef.current?.id) { sessionRef.current = saved; setSessionUser(saved); }
        return saved;
      }
      const current = latest();
      const account = actor(current);
      if (account.role !== 'ADMINMASTER') throw new Error('Solo Adminmaster puede gestionar usuarios.');
      if (!input.name.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email.trim()) || !(input.role in ROLE_LABELS)) throw new Error('Completa nombre, correo y perfil válidos.');
      if (id && !current.users.some(u => u.id === id && !u.deletedAt)) throw new Error('No encontramos este usuario.');
      if (current.users.some(u => !u.deletedAt && u.email.toLowerCase() === input.email.trim().toLowerCase() && u.id !== id)) throw new Error('Este correo ya está registrado.');
      if (input.active && current.users.filter(u => u.active && u.id !== id).length >= 20) throw new Error('La empresa puede tener hasta 20 usuarios activos.');
      if (id === account.id && (!input.active || input.role !== 'ADMINMASTER')) throw new Error('No puedes desactivar tu propio acceso ni cambiar tu perfil.');
      const next: User = { id: id || crypto.randomUUID(), name: input.name.trim(), email: input.email.trim().toLowerCase(), role: input.role, active: input.active };
      commit({ ...current, users: id ? current.users.map(u => u.id === id ? next : u) : [...current.users, next] });
      return next;
    },
    async deleteUser(id) {
      if (usingApi) {
        if (sessionRef.current?.role !== 'ADMINMASTER') throw new Error('Solo Adminmaster puede eliminar usuarios.');
        if (id === sessionRef.current.id) throw new Error('No puedes eliminar tu propia cuenta.');
        const epoch = sessionEpoch.current;
        await remote(() => apiDeleteUser(id));
        if (epoch !== sessionEpoch.current) return;
        setAccounts(current => current.filter(account => account.id !== id));
        replaceData({ ...dataRef.current, users: dataRef.current.users.filter(account => account.id !== id) });
        return;
      }
      const current = latest(), account = actor(current);
      if (account.role !== 'ADMINMASTER') throw new Error('Solo Adminmaster puede eliminar usuarios.');
      if (id === account.id) throw new Error('No puedes eliminar tu propia cuenta.');
      const target = current.users.find(person => person.id === id);
      if (!target) throw new Error('No encontramos este usuario.');
      if (target.deletedAt) return;
      commit({ ...current, users: current.users.map(person => person.id === id ? { ...person, active: false, deletedAt: new Date().toISOString() } : person) });
    },
    async resetPassword(id, password) {
      if (!usingApi) throw new Error('El restablecimiento de contraseña corresponde a la API.');
      if (id === sessionRef.current?.id) throw new Error('Utiliza Cambiar contraseña para actualizar tu propio acceso.');
      await remote(() => apiResetPassword(id, password));
      setAccounts(current => current.map(account => account.id === id ? { ...account, mustChangePassword: true } : account));
    },
  };
  return <AppContext.Provider value={value}>{children}<div className="toast-stack" aria-live="polite" aria-relevant="additions">{messages.map(item => <div className={`toast toast-${item.type}`} key={item.id} role={item.type === 'error' ? 'alert' : 'status'}>{item.type === 'error' ? <CircleAlert size={20} /> : <CheckCircle2 size={20} />}<span>{item.message}</span><button aria-label="Cerrar mensaje" onClick={() => setMessages(all => all.filter(x => x.id !== item.id))}><X size={16} /></button></div>)}</div></AppContext.Provider>;
}
export function useApp() { const context = useContext(AppContext); if (!context) throw new Error('Falta el contexto del aplicativo.'); return context; }
