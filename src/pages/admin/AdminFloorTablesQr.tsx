import React, { useCallback, useEffect, useState } from 'react';
import { Bell, Check, Copy, Download, ExternalLink, Plus, Printer, RefreshCw, ShieldOff } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { DiningTableRecord, ServiceRequestRecord } from '../../types';
import { formatIndianTime } from '../../utils/format';

const TABLE_STATUSES = [
  'AVAILABLE',
  'OCCUPIED',
  'RESERVED',
  'ORDER_RECEIVED',
  'PREPARING',
  'SERVED',
  'BILL_REQUESTED',
  'PAYMENT_PENDING',
  'CLEANING',
];

const STATUS_COLOR: Record<string, string> = {
  AVAILABLE: 'text-[#8EC582] border-[#2A4229]',
  OCCUPIED: 'text-[#E2B072] border-[#5E4521]',
  RESERVED: 'text-[#89B4E5] border-[#284263]',
  ORDER_RECEIVED: 'text-[#F0B462] border-[#6E491E]',
  PREPARING: 'text-[#E89B54] border-[#784A1E]',
  SERVED: 'text-[#7CC49E] border-[#294D3B]',
  BILL_REQUESTED: 'text-[#F0887A] border-[#6E2D26]',
  PAYMENT_PENDING: 'text-[#E88A6B] border-[#6E3626]',
  CLEANING: 'text-[#A99F93] border-[#38332E]',
};

export const AdminFloorWaiterPanel: React.FC = () => {
  const { apiFetch, subscribeWs } = useApp();
  const [tables, setTables] = useState<DiningTableRecord[]>([]);
  const [requests, setRequests] = useState<ServiceRequestRecord[]>([]);
  const [sectionFilter, setSectionFilter] = useState('ALL');

  const loadData = useCallback(async () => {
    try {
      const [tRes, rRes] = await Promise.all([
        apiFetch<{ tables: DiningTableRecord[] }>('/api/admin/tables'),
        apiFetch<{ requests: ServiceRequestRecord[] }>('/api/admin/service-requests'),
      ]);
      setTables(tRes.tables || []);
      setRequests(rRes.requests || []);
    } catch (err) {
      console.error(err);
    }
  }, [apiFetch]);

  useEffect(() => {
    loadData();
    return subscribeWs((msg) => {
      if (msg.event.startsWith('table:') || msg.event.startsWith('service_request:')) {
        loadData();
      }
    });
  }, [loadData, subscribeWs]);

  const updateTableStatus = async (tableId: number, status: string) => {
    await apiFetch(`/api/admin/tables/${tableId}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    await loadData();
  };

  const updateRequest = async (id: number, status: string) => {
    await apiFetch(`/api/admin/service-requests/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    await loadData();
  };

  const sections = ['ALL', ...Array.from(new Set(tables.map((t) => t.section)))];
  const filteredTables = sectionFilter === 'ALL' ? tables : tables.filter((t) => t.section === sectionFilter);
  const pendingRequests = requests.filter((r) => r.status !== 'COMPLETED');

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-serif text-3xl font-semibold text-[#FAF7F2]">Floor Plan & Waiter Automation</h2>
          <p className="text-xs text-[#9C9186] mt-0.5">
            Live table status management and instant customer service notifications.
          </p>
        </div>
        <div className="flex items-center gap-1 p-1 bg-[#1D1A17] border border-[#2C2722] rounded-lg">
          {sections.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setSectionFilter(s)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                sectionFilter === s ? 'bg-[#C27832] text-[#161412]' : 'text-[#BFB5A8]'
              }`}
            >
              {s}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Interactive Floor Plan */}
        <div className="lg:col-span-8 grid grid-cols-2 sm:grid-cols-3 gap-4">
          {filteredTables.map((tbl) => (
            <div
              key={tbl.id}
              className={`p-4 bg-[#171513] border rounded-xl space-y-3 ${STATUS_COLOR[tbl.status] || 'border-[#2A2622]'}`}
            >
              <div className="flex items-start justify-between">
                <div>
                  <p className="font-semibold text-base text-[#FAF7F2]">{tbl.label}</p>
                  <p className="text-xs text-[#9C9186]">
                    {tbl.section} · {tbl.capacity} seats
                  </p>
                </div>
                <span className="font-mono text-xs text-[#8C8277]">{tbl.tableNumber}</span>
              </div>

              <select
                aria-label={`Change status for ${tbl.label}`}
                value={tbl.status}
                onChange={(e) => updateTableStatus(tbl.id, e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs bg-[#100F0E] border border-[#302B26] text-[#FAF7F2] rounded-lg"
              >
                {TABLE_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {st.replace(/_/g, ' ')}
                  </option>
                ))}
              </select>

              {tbl.activeSession && (
                <p className="text-[11px] text-[#BFB5A8] truncate">
                  Active: {tbl.activeSession.guestName} ({tbl.activeSession.status})
                </p>
              )}
            </div>
          ))}
        </div>

        {/* Waiter Live Request Queue */}
        <div className="lg:col-span-4 p-5 bg-[#171513] border border-[#2A2622] rounded-xl space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-serif text-xl text-[#FAF7F2] flex items-center gap-2">
              <Bell className="w-4 h-4 text-[#C27832]" />
              <span>Service Requests ({pendingRequests.length})</span>
            </h3>
          </div>

          {pendingRequests.length === 0 ? (
            <p className="text-xs text-[#8C8277]">No active table service requests right now.</p>
          ) : (
            <div className="space-y-3">
              {pendingRequests.map((req) => (
                <div key={req.id} className="p-3.5 bg-[#1F1C19] border border-[#322C27] rounded-lg space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-[#FAF7F2]">{req.tableLabel}</span>
                    <span className="font-mono text-[11px] text-[#9C9186] tabular-nums">
                      {formatIndianTime(req.createdAt)}
                    </span>
                  </div>
                  <p className="text-xs font-medium text-[#E2B072]">{req.requestType.replace(/_/g, ' ')}</p>
                  {req.notes && <p className="text-xs text-[#BFB5A8]">{req.notes}</p>}
                  <div className="flex gap-2">
                    {req.status === 'PENDING' && (
                      <button
                        type="button"
                        onClick={() => updateRequest(req.id, 'ACKNOWLEDGED')}
                        className="flex-1 py-1.5 text-xs font-medium bg-[#2C2621] text-[#FAF7F2] rounded hover:bg-[#3A322C] cursor-pointer"
                      >
                        Acknowledge
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => updateRequest(req.id, 'COMPLETED')}
                      className="flex-1 py-1.5 text-xs font-semibold bg-[#2E7D47] text-white rounded hover:bg-[#25693B] flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>Complete</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

// ==================== TABLES & PRINTABLE BRANDED QR CODES ====================

export const AdminTablesQrPanel: React.FC = () => {
  const { apiFetch, restaurant } = useApp();
  const [tables, setTables] = useState<DiningTableRecord[]>([]);
  const [newNum, setNewNum] = useState('');
  const [newLabel, setNewLabel] = useState('');
  const [newSection, setNewSection] = useState('Main Dining');
  const [newCapacity, setNewCapacity] = useState(4);
  const [creating, setCreating] = useState(false);
  const [copiedId, setCopiedId] = useState<number | null>(null);
  const [printMode, setPrintMode] = useState<'NONE' | 'BULK' | number>('NONE');

  const loadTables = useCallback(async () => {
    try {
      const res = await apiFetch<{ tables: DiningTableRecord[] }>('/api/admin/tables');
      setTables(res.tables || []);
    } catch (err) {
      console.error(err);
    }
  }, [apiFetch]);

  useEffect(() => {
    loadTables();
  }, [loadTables]);

  const handleCreateTable = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newNum.trim() || !newLabel.trim()) return;
    setCreating(true);
    try {
      await apiFetch('/api/admin/tables', {
        method: 'POST',
        body: JSON.stringify({
          tableNumber: newNum,
          label: newLabel,
          section: newSection,
          capacity: newCapacity,
        }),
      });
      setNewNum('');
      setNewLabel('');
      await loadTables();
    } catch (err) {
      console.error(err);
    } finally {
      setCreating(false);
    }
  };

  const regenerateQr = async (tableId: number) => {
    await apiFetch(`/api/admin/tables/${tableId}/regenerate-qr`, { method: 'POST' });
    await loadTables();
  };

  const revokeQr = async (tableId: number) => {
    await apiFetch(`/api/admin/tables/${tableId}/revoke-qr`, { method: 'POST' });
    await loadTables();
  };

  const copyUrl = (id: number, url: string) => {
    navigator.clipboard.writeText(url);
    setCopiedId(id);
    window.setTimeout(() => setCopiedId(null), 2000);
  };

  const downloadPng = (tbl: DiningTableRecord) => {
    if (!tbl.qrDataUrl) return;
    const link = document.createElement('a');
    link.href = tbl.qrDataUrl;
    link.download = `venkatgiri-${tbl.tableNumber.toLowerCase()}-qr.png`;
    link.click();
  };

  const printCards =
    printMode === 'BULK'
      ? tables.filter((t) => t.qrDataUrl)
      : typeof printMode === 'number'
      ? tables.filter((t) => t.id === printMode && t.qrDataUrl)
      : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 no-print">
        <div>
          <h2 className="font-serif text-3xl font-semibold text-[#FAF7F2]">Tables & Secure QR Management</h2>
          <p className="text-xs text-[#9C9186] mt-0.5">
            Every table uses a cryptographically random 32-character token. Revoke, regenerate, download, or print tent
            cards anytime.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setPrintMode('BULK')}
          className="px-4 py-2 text-xs font-semibold bg-[#C27832] text-[#161412] rounded-lg hover:bg-[#D48A42] flex items-center gap-2 cursor-pointer self-start"
        >
          <Printer className="w-4 h-4" />
          <span>Print Bulk QR Tent Cards ({tables.length})</span>
        </button>
      </div>

      {/* Add New Table Form */}
      <form
        onSubmit={handleCreateTable}
        className="p-5 bg-[#171513] border border-[#2A2622] rounded-xl grid grid-cols-1 sm:grid-cols-5 gap-3 no-print"
      >
        <input
          type="text"
          required
          value={newNum}
          onChange={(e) => setNewNum(e.target.value)}
          placeholder="Code (e.g. T13)"
          className="px-3 py-2 text-xs bg-[#100F0E] border border-[#302B26] rounded-lg text-white uppercase"
        />
        <input
          type="text"
          required
          value={newLabel}
          onChange={(e) => setNewLabel(e.target.value)}
          placeholder="Label (e.g. Table 13)"
          className="px-3 py-2 text-xs bg-[#100F0E] border border-[#302B26] rounded-lg text-white"
        />
        <select
          value={newSection}
          onChange={(e) => setNewSection(e.target.value)}
          className="px-3 py-2 text-xs bg-[#100F0E] border border-[#302B26] rounded-lg text-white"
        >
          <option value="Main Dining">Main Dining</option>
          <option value="Family AC">Family AC</option>
          <option value="Garden Courtyard">Garden Courtyard</option>
          <option value="Private Cabin">Private Cabin</option>
        </select>
        <input
          type="number"
          min={1}
          max={20}
          value={newCapacity}
          onChange={(e) => setNewCapacity(Number(e.target.value))}
          className="px-3 py-2 text-xs bg-[#100F0E] border border-[#302B26] rounded-lg text-white font-mono"
        />
        <button
          type="submit"
          disabled={creating}
          className="px-4 py-2 text-xs font-semibold bg-[#FAF7F2] text-[#161412] rounded-lg hover:bg-[#E2B072] flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Add Table & QR</span>
        </button>
      </form>

      {/* QR Table Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 no-print">
        {tables.map((tbl) => (
          <div key={tbl.id} className="p-5 bg-[#171513] border border-[#2A2622] rounded-xl space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="font-semibold text-base text-[#FAF7F2]">{tbl.label}</h3>
                <p className="text-xs text-[#9C9186]">
                  {tbl.tableNumber} · {tbl.section} · {tbl.capacity} seats
                </p>
              </div>
              <span className="font-mono text-[11px] text-[#D99B52] tabular-nums">
                {tbl.qr ? `${tbl.qr.scanCount} scans` : 'Revoked'}
              </span>
            </div>

            {tbl.qrDataUrl ? (
              <div className="flex items-center gap-4">
                <img
                  src={tbl.qrDataUrl}
                  alt={`QR Code for ${tbl.label}`}
                  className="w-24 h-24 rounded-lg bg-[#FAF7F2] p-1 shrink-0"
                />
                <div className="space-y-1.5 min-w-0 flex-1 text-xs">
                  <p className="font-mono text-[10px] text-[#9C9186] truncate">Token: {tbl.qr?.token}</p>
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    <a
                      href={`/table/${tbl.qr?.token}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#26221E] text-[#FAF7F2] rounded hover:bg-[#352F29]"
                    >
                      <ExternalLink className="w-3 h-3" />
                      <span>Test</span>
                    </a>
                    <button
                      type="button"
                      onClick={() => copyUrl(tbl.id, tbl.orderUrl || '')}
                      className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#26221E] text-[#FAF7F2] rounded hover:bg-[#352F29] cursor-pointer"
                    >
                      <Copy className="w-3 h-3" />
                      <span>{copiedId === tbl.id ? 'Copied' : 'Link'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => downloadPng(tbl)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#26221E] text-[#FAF7F2] rounded hover:bg-[#352F29] cursor-pointer"
                    >
                      <Download className="w-3 h-3" />
                      <span>PNG</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setPrintMode(tbl.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#26221E] text-[#FAF7F2] rounded hover:bg-[#352F29] cursor-pointer"
                    >
                      <Printer className="w-3 h-3" />
                      <span>Card</span>
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="p-4 bg-[#221917] border border-[#4D2A24] rounded-lg text-xs text-[#E39686]">
                QR code deactivated. Regenerate below to enable table ordering.
              </div>
            )}

            <div className="flex items-center gap-2 pt-3 border-t border-[#26221E]">
              <button
                type="button"
                onClick={() => regenerateQr(tbl.id)}
                className="flex-1 py-1.5 text-xs font-medium bg-[#25211D] text-[#E5DDD2] rounded-lg hover:bg-[#352E28] flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Regenerate Token</span>
              </button>
              {tbl.qr && (
                <button
                  type="button"
                  onClick={() => revokeQr(tbl.id)}
                  className="px-3 py-1.5 text-xs font-medium text-[#E39686] hover:bg-[#2B1A18] rounded-lg flex items-center gap-1 cursor-pointer"
                >
                  <ShieldOff className="w-3.5 h-3.5" />
                  <span>Revoke</span>
                </button>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Printable Branded QR Tent Cards Modal */}
      {printMode !== 'NONE' && (
        <div className="fixed inset-0 z-50 bg-black/80 overflow-y-auto p-6">
          <div className="max-w-5xl mx-auto bg-white text-[#1A1714] rounded-xl p-6 space-y-6">
            <div className="flex items-center justify-between border-b border-[#E5DDD0] pb-4 no-print">
              <div>
                <h3 className="font-serif text-2xl font-semibold">Printable Branded Table QR Cards</h3>
                <p className="text-xs text-[#6F655B]">Use browser Print → Save as PDF or print directly on A4 cardstock.</p>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="px-4 py-2 text-xs font-semibold bg-[#B45309] text-white rounded-lg flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-4 h-4" />
                  <span>Print / Save PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPrintMode('NONE')}
                  className="px-4 py-2 text-xs font-medium border border-[#D4C8B8] rounded-lg cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-6">
              {printCards.map((tbl) => (
                <div
                  key={tbl.id}
                  className="border-2 border-[#1A1714] rounded-xl p-6 text-center space-y-3 bg-[#FAF7F2] break-inside-avoid"
                >
                  <p className="font-serif text-2xl font-bold text-[#1A1714]">
                    {restaurant?.name || 'Venkatgiri Restaurant'}
                  </p>
                  <p className="text-[11px] text-[#9A5B1F] uppercase tracking-wider">
                    Scan to Browse Menu & Order
                  </p>
                  {tbl.qrDataUrl && (
                    <img
                      src={tbl.qrDataUrl}
                      alt={`Printable QR for ${tbl.label}`}
                      className="w-44 h-44 mx-auto border border-[#DFD5C6] rounded-lg bg-white p-2"
                    />
                  )}
                  <div className="pt-1">
                    <p className="font-serif text-2xl font-semibold text-[#1A1714]">{tbl.label}</p>
                    <p className="text-xs text-[#645A50]">
                      {tbl.section} · Kalaburagi
                    </p>
                  </div>
                  <p className="text-[10px] text-[#7D7267]">English · ಕನ್ನಡ · हिन्दी · No App Required</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
