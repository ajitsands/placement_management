/**
 * Invoices View - Monthly Uninvoiced Billing & Generated Invoice Ledger
 * Populates uninvoiced due items by Month/Year with Candidate Name, Ref No, Employer, Due Date, and Amount,
 * allowing multi-select check & Generate Invoice, plus Printable Invoice View.
 */

function InvoicesView({ state }) {
  const { useState, useMemo } = React;
  const { claims = [], milestones = [], candidates = [], invoices = [], settings = {} } = state || {};
  const currency = settings.currency || 'BHD';

  const currentMonthStr = new Date().toISOString().slice(0, 7); // YYYY-MM
  const [activeTab, setActiveTab] = useState('uninvoiced'); // 'uninvoiced' | 'invoices'
  const [selectedMonth, setSelectedMonth] = useState(currentMonthStr);
  const [allMonths, setAllMonths] = useState(true);
  const [selectedEmployer, setSelectedEmployer] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedClaimIds, setSelectedClaimIds] = useState([]);

  // Generate Invoice Modal state
  const [isGenerateOpen, setIsGenerateOpen] = useState(false);
  const [invoiceNo, setInvoiceNo] = useState('');
  const [invoiceDate, setInvoiceDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [invoiceDueDate, setInvoiceDueDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [invoiceNotes, setInvoiceNotes] = useState('');
  const [saving, setSaving] = useState(false);

  // Print / View Invoice Modal state
  const [viewInvoice, setViewInvoice] = useState(null);

  const candidateMap = useMemo(() => {
    const map = {};
    (candidates || []).forEach(c => { map[Number(c.id)] = c; });
    return map;
  }, [candidates]);

  const milestoneMap = useMemo(() => {
    const map = {};
    (milestones || []).forEach(m => { map[Number(m.id)] = m; });
    return map;
  }, [milestones]);

  const invoicedClaimIdSet = useMemo(() => {
    const set = new Set();
    (invoices || []).forEach(inv => {
      if (String(inv.status || '').toLowerCase() === 'cancelled') return;
      (inv.claim_ids || []).forEach(cid => set.add(Number(cid)));
      (inv.items || []).forEach(it => {
        if (it.claim_id) set.add(Number(it.claim_id));
      });
    });
    return set;
  }, [invoices]);

  // All uninvoiced eligible claims enriched with Candidate Name, Ref, Employer, Due Date, Amount
  const uninvoicedItems = useMemo(() => {
    return (claims || [])
      .filter(cl => {
        const st = String(cl.status || '').toLowerCase();
        if (st === 'disputed' || st === 'terminated') return false;
        if (invoicedClaimIdSet.has(Number(cl.id))) return false;
        return true;
      })
      .map(cl => {
        const cand = candidateMap[Number(cl.candidate_id)] || {};
        const ms = milestoneMap[Number(cl.milestone_id)] || {};
        const dueDate = ms.due_date || cl.claim_date || (cl.created_at ? String(cl.created_at).slice(0, 10) : '');
        return {
          claim_id: Number(cl.id),
          claim_ref: cl.claim_ref || `CLM-${cl.id}`,
          candidate_id: Number(cl.candidate_id),
          candidate_name: cl.candidate_name || cand.full_name || 'Candidate',
          candidate_ref: cl.candidate_ref || cand.ref_no || '',
          candidate_cpr: cl.candidate_cpr || cand.cpr_no || '',
          company_name: cl.company_name || cand.company_name || 'Employer',
          employer_cr: cl.employer_cr || cand.employer_cr || '',
          milestone_title: cl.milestone_title || ms.milestone_title || cl.claim_type || 'Milestone Claim',
          due_date: dueDate,
          amount_bhd: Number(cl.claim_amount_bhd || 0)
        };
      })
      .sort((a, b) => String(a.due_date || '').localeCompare(String(b.due_date || '')));
  }, [claims, invoicedClaimIdSet, candidateMap, milestoneMap]);

  const employersList = useMemo(() => {
    const set = new Set();
    uninvoicedItems.forEach(it => { if (it.company_name) set.add(it.company_name); });
    return Array.from(set).sort();
  }, [uninvoicedItems]);

  const filteredUninvoiced = useMemo(() => {
    return uninvoicedItems.filter(it => {
      if (!allMonths && selectedMonth) {
        if (!String(it.due_date || '').startsWith(selectedMonth)) return false;
      }
      if (selectedEmployer && it.company_name !== selectedEmployer) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const hay = `${it.candidate_name} ${it.candidate_ref} ${it.company_name} ${it.claim_ref} ${it.milestone_title}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [uninvoicedItems, allMonths, selectedMonth, selectedEmployer, searchQuery]);

  const selectedItems = useMemo(() => {
    const idSet = new Set(selectedClaimIds.map(Number));
    return filteredUninvoiced.filter(it => idSet.has(it.claim_id));
  }, [filteredUninvoiced, selectedClaimIds]);

  const selectedTotal = useMemo(() => {
    return selectedItems.reduce((sum, it) => sum + Number(it.amount_bhd || 0), 0);
  }, [selectedItems]);

  const toggleSelect = (claimId) => {
    const numId = Number(claimId);
    setSelectedClaimIds(prev => prev.includes(numId) ? prev.filter(x => x !== numId) : [...prev, numId]);
  };

  const toggleSelectAll = () => {
    if (selectedItems.length === filteredUninvoiced.length && filteredUninvoiced.length > 0) {
      setSelectedClaimIds([]);
    } else {
      setSelectedClaimIds(filteredUninvoiced.map(it => it.claim_id));
    }
  };

  const handleOpenGenerate = async () => {
    if (selectedItems.length === 0) {
      window.AppStore.showNotification('Please check at least one uninvoiced item first.', 'warning');
      return;
    }
    try {
      const res = await window.api.invoices.getNextCode();
      setInvoiceNo(res?.next_code || `INV-${new Date().getFullYear()}-001`);
    } catch (e) {
      setInvoiceNo(`INV-${new Date().getFullYear()}-001`);
    }
    const maxDue = selectedItems.reduce((acc, it) => (it.due_date && it.due_date > acc ? it.due_date : acc), '');
    setInvoiceDate(new Date().toISOString().split('T')[0]);
    setInvoiceDueDate(maxDue || new Date().toISOString().split('T')[0]);
    setInvoiceNotes('');
    setIsGenerateOpen(true);
  };

  const handleConfirmGenerate = async (e) => {
    e.preventDefault();
    if (selectedItems.length === 0) return;
    setSaving(true);
    try {
      const created = await window.api.invoices.create({
        invoice_no: invoiceNo.trim(),
        invoice_date: invoiceDate,
        due_date: invoiceDueDate,
        notes: invoiceNotes.trim(),
        items: selectedItems,
        claim_ids: selectedItems.map(it => it.claim_id),
        total_amount_bhd: selectedTotal
      });
      setIsGenerateOpen(false);
      setSelectedClaimIds([]);
      await window.AppStore.refreshData(true);
      window.AppStore.showNotification(`Invoice ${created.invoice_no || invoiceNo} generated successfully!`, 'success');
      setActiveTab('invoices');
    } catch (err) {
      window.AppStore.showNotification('Failed to generate invoice: ' + err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleMarkPaid = async (inv) => {
    try {
      await window.api.invoices.update(inv.id, { status: 'paid' });
      await window.AppStore.refreshData(true);
      window.AppStore.showNotification(`Invoice ${inv.invoice_no} marked as Paid.`, 'success');
    } catch (err) {
      window.AppStore.showNotification('Error updating invoice: ' + err.message, 'error');
    }
  };

  const handleDeleteInvoice = async (inv) => {
    const swal = window.Swal || window.swal;
    if (swal) {
      const res = await swal.fire({
        title: 'Delete Invoice?',
        text: `Remove ${inv.invoice_no}? Linked claims will return to Monthly Uninvoiced.`,
        icon: 'warning',
        showCancelButton: true,
        confirmButtonColor: '#ef4444',
        confirmButtonText: 'Yes, Delete'
      });
      if (!res.isConfirmed) return;
    }
    try {
      await window.api.invoices.delete(inv.id);
      await window.AppStore.refreshData(true);
      window.AppStore.showNotification(`Invoice ${inv.invoice_no} deleted.`, 'info');
    } catch (err) {
      window.AppStore.showNotification('Error deleting invoice: ' + err.message, 'error');
    }
  };

  const handlePrintInvoice = (inv) => {
    const win = window.open('', '_blank', 'width=900,height=700');
    if (!win) {
      window.print();
      return;
    }
    const rowsHtml = (inv.items || []).map((it, idx) => `
      <tr>
        <td style="padding:8px;border:1px solid #cbd5e1;">${idx + 1}</td>
        <td style="padding:8px;border:1px solid #cbd5e1;"><strong>${it.candidate_name || ''}</strong></td>
        <td style="padding:8px;border:1px solid #cbd5e1;font-family:monospace;">${it.candidate_ref || ''}</td>
        <td style="padding:8px;border:1px solid #cbd5e1;">${it.company_name || ''}</td>
        <td style="padding:8px;border:1px solid #cbd5e1;">${it.milestone_title || ''} (${it.claim_ref || ''})</td>
        <td style="padding:8px;border:1px solid #cbd5e1;">${it.due_date || ''}</td>
        <td style="padding:8px;border:1px solid #cbd5e1;text-align:right;font-weight:700;">${currency} ${Number(it.amount_bhd || 0).toFixed(3)}</td>
      </tr>
    `).join('');

    win.document.write(`
      <html><head><title>Invoice ${inv.invoice_no}</title></head>
      <body style="font-family:Arial,sans-serif;padding:30px;color:#0f172a;">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #1e293b;padding-bottom:14px;margin-bottom:20px;">
          <div>
            <h2 style="margin:0;">TAX INVOICE</h2>
            <div style="font-size:13px;color:#475569;margin-top:4px;">${settings.app_name || 'Placement & Claims Management Portal'}</div>
          </div>
          <div style="text-align:right;font-size:13px;">
            <div><strong>Invoice No:</strong> ${inv.invoice_no}</div>
            <div><strong>Invoice Date:</strong> ${inv.invoice_date}</div>
            <div><strong>Due Date:</strong> ${inv.due_date || inv.invoice_date}</div>
            <div><strong>Status:</strong> ${(inv.status || 'issued').toUpperCase()}</div>
          </div>
        </div>
        <div style="margin-bottom:16px;font-size:14px;">
          <strong>Bill To (Employer):</strong> ${inv.company_name || 'Employer'}
        </div>
        <table style="width:100%;border-collapse:collapse;font-size:13px;margin-bottom:18px;">
          <thead>
            <tr style="background:#f1f5f9;">
              <th style="padding:8px;border:1px solid #cbd5e1;text-align:left;">#</th>
              <th style="padding:8px;border:1px solid #cbd5e1;text-align:left;">Candidate Name</th>
              <th style="padding:8px;border:1px solid #cbd5e1;text-align:left;">Ref No</th>
              <th style="padding:8px;border:1px solid #cbd5e1;text-align:left;">Employer</th>
              <th style="padding:8px;border:1px solid #cbd5e1;text-align:left;">Description</th>
              <th style="padding:8px;border:1px solid #cbd5e1;text-align:left;">Due Date</th>
              <th style="padding:8px;border:1px solid #cbd5e1;text-align:right;">Amount (${currency})</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
          <tfoot>
            <tr>
              <td colspan="6" style="padding:10px;border:1px solid #cbd5e1;text-align:right;font-weight:800;">TOTAL AMOUNT</td>
              <td style="padding:10px;border:1px solid #cbd5e1;text-align:right;font-weight:800;font-size:15px;">${currency} ${Number(inv.total_amount_bhd || 0).toFixed(3)}</td>
            </tr>
          </tfoot>
        </table>
        ${inv.notes ? `<div style="font-size:13px;color:#475569;"><strong>Notes:</strong> ${inv.notes}</div>` : ''}
        <script>window.onload = function(){ window.print(); };</script>
      </body></html>
    `);
    win.document.close();
  };

  return (
    <div>
      <div className="page-header" style={{ marginBottom: '0.85rem' }}>
        <div className="page-title-group">
          <h1>🧾 Invoices & Monthly Uninvoiced Billing</h1>
          <p className="page-subtitle">
            Review monthly uninvoiced due claims by candidate, ref no, employer &amp; amount, check items, and generate invoices
          </p>
        </div>
        <div className="header-actions" style={{ display: 'flex', gap: '0.5rem' }}>
          {activeTab === 'uninvoiced' && (
            <button
              type="button"
              className="btn btn-primary"
              disabled={selectedItems.length === 0}
              onClick={handleOpenGenerate}
            >
              🧾 Generate Invoice ({selectedItems.length})
            </button>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '0.85rem', flexWrap: 'wrap' }}>
        <button
          type="button"
          className={`btn btn-sm ${activeTab === 'uninvoiced' ? 'btn-primary' : 'btn-outline'}`}
          style={{ borderRadius: 'var(--radius-full)', padding: '0.35rem 0.9rem', fontSize: '0.82rem', fontWeight: 700 }}
          onClick={() => setActiveTab('uninvoiced')}
        >
          ⏳ Monthly Uninvoiced ({uninvoicedItems.length})
        </button>
        <button
          type="button"
          className={`btn btn-sm ${activeTab === 'invoices' ? 'btn-primary' : 'btn-outline'}`}
          style={{ borderRadius: 'var(--radius-full)', padding: '0.35rem 0.9rem', fontSize: '0.82rem', fontWeight: 700 }}
          onClick={() => setActiveTab('invoices')}
        >
          🧾 Generated Invoices ({(invoices || []).length})
        </button>
      </div>

      {activeTab === 'uninvoiced' ? (
        <div>
          {/* Filters */}
          <div className="card" style={{ padding: '0.75rem 1rem', marginBottom: '0.85rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.75rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.8rem', fontWeight: 700, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={allMonths}
                  onChange={e => setAllMonths(e.target.checked)}
                />
                All Months
              </label>
              {!allMonths && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                  <span style={{ fontSize: '0.8rem', fontWeight: 700 }}>📅 Due Month:</span>
                  <input
                    type="month"
                    className="input-control"
                    style={{ padding: '0.25rem 0.5rem', fontSize: '0.8rem', width: 'auto' }}
                    value={selectedMonth}
                    onChange={e => setSelectedMonth(e.target.value)}
                  />
                </div>
              )}

              <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                <span style={{ fontSize: '0.8rem', fontWeight: 700 }}>🏢 Employer:</span>
                <select
                  className="select-control"
                  style={{ padding: '0.3rem 0.65rem', fontSize: '0.8rem', minWidth: '170px', width: 'auto' }}
                  value={selectedEmployer}
                  onChange={e => setSelectedEmployer(e.target.value)}
                >
                  <option value="">All Employers</option>
                  {employersList.map(emp => <option key={emp} value={emp}>{emp}</option>)}
                </select>
              </div>

              <input
                type="text"
                className="input-control"
                style={{ width: '240px', padding: '0.3rem 0.65rem', fontSize: '0.8rem' }}
                placeholder="🔍 Search Candidate, Ref No, Employer..."
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
              />
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
              <span style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                Selected: <strong>{selectedItems.length}</strong> &bull; Total: <strong style={{ color: 'var(--primary)' }}>{currency} {selectedTotal.toFixed(3)}</strong>
              </span>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={selectedItems.length === 0}
                onClick={handleOpenGenerate}
              >
                🧾 Generate Invoice
              </button>
            </div>
          </div>

          {/* Uninvoiced Table */}
          <div className="card" style={{ overflowX: 'auto' }}>
            <table className="data-table" style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.84rem' }}>
              <thead>
                <tr style={{ background: 'var(--bg-tertiary)', textAlign: 'left' }}>
                  <th style={{ padding: '0.65rem 0.75rem', width: '40px' }}>
                    <input
                      type="checkbox"
                      checked={filteredUninvoiced.length > 0 && selectedItems.length === filteredUninvoiced.length}
                      onChange={toggleSelectAll}
                      title="Select all"
                    />
                  </th>
                  <th style={{ padding: '0.65rem 0.75rem' }}>Due Date</th>
                  <th style={{ padding: '0.65rem 0.75rem' }}>Candidate Name</th>
                  <th style={{ padding: '0.65rem 0.75rem' }}>Ref No</th>
                  <th style={{ padding: '0.65rem 0.75rem' }}>Employer</th>
                  <th style={{ padding: '0.65rem 0.75rem' }}>Milestone / Claim Ref</th>
                  <th style={{ padding: '0.65rem 0.75rem', textAlign: 'right' }}>Amount ({currency})</th>
                </tr>
              </thead>
              <tbody>
                {filteredUninvoiced.length > 0 ? filteredUninvoiced.map(it => {
                  const checked = selectedClaimIds.includes(it.claim_id);
                  return (
                    <tr
                      key={it.claim_id}
                      style={{
                        borderTop: '1px solid var(--border-light)',
                        background: checked ? 'rgba(37, 99, 235, 0.05)' : 'transparent',
                        cursor: 'pointer'
                      }}
                      onClick={() => toggleSelect(it.claim_id)}
                    >
                      <td style={{ padding: '0.6rem 0.75rem' }} onClick={e => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleSelect(it.claim_id)}
                        />
                      </td>
                      <td style={{ padding: '0.6rem 0.75rem', fontWeight: 600 }}>
                        {window.formatAppDate ? window.formatAppDate(it.due_date) : it.due_date}
                      </td>
                      <td style={{ padding: '0.6rem 0.75rem', fontWeight: 700 }}>
                        {it.candidate_name}
                      </td>
                      <td style={{ padding: '0.6rem 0.75rem', fontFamily: 'var(--font-mono)', fontWeight: 600, color: 'var(--primary)' }}>
                        {it.candidate_ref}
                      </td>
                      <td style={{ padding: '0.6rem 0.75rem' }}>
                        {it.company_name}
                        {it.employer_cr && <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>CR: {it.employer_cr}</div>}
                      </td>
                      <td style={{ padding: '0.6rem 0.75rem' }}>
                        <span className="badge badge-info" style={{ fontSize: '0.72rem' }}>{it.milestone_title}</span>
                        <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>{it.claim_ref}</div>
                      </td>
                      <td style={{ padding: '0.6rem 0.75rem', textAlign: 'right', fontWeight: 800, fontFamily: 'var(--font-mono)', color: 'var(--success)' }}>
                        {Number(it.amount_bhd || 0).toFixed(3)}
                      </td>
                    </tr>
                  );
                }) : (
                  <tr>
                    <td colSpan="7" style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                      No uninvoiced due items found for the selected criteria.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        /* Generated Invoices List */
        <div className="card" style={{ overflowX: 'auto' }}>
          <table className="data-table" style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.84rem' }}>
            <thead>
              <tr style={{ background: 'var(--bg-tertiary)', textAlign: 'left' }}>
                <th style={{ padding: '0.65rem 0.75rem' }}>Invoice No</th>
                <th style={{ padding: '0.65rem 0.75rem' }}>Invoice / Due Date</th>
                <th style={{ padding: '0.65rem 0.75rem' }}>Employer</th>
                <th style={{ padding: '0.65rem 0.75rem' }}>Candidate(s) &amp; Ref No</th>
                <th style={{ padding: '0.65rem 0.75rem', textAlign: 'right' }}>Amount ({currency})</th>
                <th style={{ padding: '0.65rem 0.75rem' }}>Status</th>
                <th style={{ padding: '0.65rem 0.75rem', textAlign: 'center' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {(invoices || []).length > 0 ? (invoices || []).map(inv => (
                <tr key={inv.id} style={{ borderTop: '1px solid var(--border-light)' }}>
                  <td style={{ padding: '0.65rem 0.75rem', fontFamily: 'var(--font-mono)', fontWeight: 800, color: 'var(--primary)' }}>
                    {inv.invoice_no}
                  </td>
                  <td style={{ padding: '0.65rem 0.75rem' }}>
                    <div>Inv: {window.formatAppDate ? window.formatAppDate(inv.invoice_date) : inv.invoice_date}</div>
                    <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                      Due: {window.formatAppDate ? window.formatAppDate(inv.due_date || inv.invoice_date) : (inv.due_date || inv.invoice_date)}
                    </div>
                  </td>
                  <td style={{ padding: '0.65rem 0.75rem', fontWeight: 700 }}>
                    {inv.company_name}
                  </td>
                  <td style={{ padding: '0.65rem 0.75rem' }}>
                    {(inv.items || []).map((it, idx) => (
                      <div key={idx} style={{ fontSize: '0.76rem' }}>
                        <strong>{it.candidate_name}</strong> <span style={{ fontFamily: 'var(--font-mono)', color: 'var(--text-muted)' }}>({it.candidate_ref})</span> — {currency} {Number(it.amount_bhd || 0).toFixed(3)}
                      </div>
                    ))}
                  </td>
                  <td style={{ padding: '0.65rem 0.75rem', textAlign: 'right', fontWeight: 800, fontFamily: 'var(--font-mono)', color: 'var(--success)' }}>
                    {Number(inv.total_amount_bhd || 0).toFixed(3)}
                  </td>
                  <td style={{ padding: '0.65rem 0.75rem' }}>
                    <span className={`badge ${inv.status === 'paid' ? 'badge-success' : 'badge-warning'}`} style={{ fontSize: '0.72rem', textTransform: 'uppercase' }}>
                      {inv.status || 'issued'}
                    </span>
                  </td>
                  <td style={{ padding: '0.65rem 0.75rem', textAlign: 'center' }}>
                    <div style={{ display: 'inline-flex', gap: '0.35rem' }}>
                      <button type="button" className="btn btn-outline btn-sm" onClick={() => setViewInvoice(inv)} title="View Invoice">
                        👁️ View
                      </button>
                      <button type="button" className="btn btn-outline btn-sm" onClick={() => handlePrintInvoice(inv)} title="Print Invoice">
                        🖨️
                      </button>
                      {inv.status !== 'paid' && (
                        <button type="button" className="btn btn-success btn-sm" onClick={() => handleMarkPaid(inv)} title="Mark Paid">
                          ✓ Paid
                        </button>
                      )}
                      <button type="button" className="btn btn-outline btn-sm" style={{ color: 'var(--danger)', borderColor: 'var(--danger)' }} onClick={() => handleDeleteInvoice(inv)} title="Delete Invoice">
                        🗑️
                      </button>
                    </div>
                  </td>
                </tr>
              )) : (
                <tr>
                  <td colSpan="7" style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                    No invoices generated yet. Select uninvoiced items in the Monthly Uninvoiced tab to generate an invoice.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Generate Invoice Confirmation Modal */}
      {isGenerateOpen && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ maxWidth: '760px', width: '95vw', maxHeight: '90vh', overflowY: 'auto' }}>
            <div className="modal-header">
              <h2 className="modal-title">🧾 Generate Invoice</h2>
              <button className="modal-close-btn" onClick={() => setIsGenerateOpen(false)}>✕</button>
            </div>
            <form onSubmit={handleConfirmGenerate}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '0.75rem' }}>
                  <div>
                    <label className="form-label" style={{ fontWeight: 700, fontSize: '0.8rem' }}>Invoice No *</label>
                    <input type="text" className="input-control" value={invoiceNo} onChange={e => setInvoiceNo(e.target.value)} required />
                  </div>
                  <div>
                    <label className="form-label" style={{ fontWeight: 700, fontSize: '0.8rem' }}>Invoice Date *</label>
                    <input type="date" className="input-control" value={invoiceDate} onChange={e => setInvoiceDate(e.target.value)} required />
                  </div>
                  <div>
                    <label className="form-label" style={{ fontWeight: 700, fontSize: '0.8rem' }}>Due Date *</label>
                    <input type="date" className="input-control" value={invoiceDueDate} onChange={e => setInvoiceDueDate(e.target.value)} required />
                  </div>
                </div>

                <div style={{ border: '1px solid var(--border-light)', borderRadius: '6px', maxHeight: '220px', overflowY: 'auto' }}>
                  <table style={{ width: '100%', fontSize: '0.8rem', borderCollapse: 'collapse' }}>
                    <thead style={{ background: 'var(--bg-tertiary)' }}>
                      <tr>
                        <th style={{ padding: '0.45rem 0.6rem', textAlign: 'left' }}>Candidate</th>
                        <th style={{ padding: '0.45rem 0.6rem', textAlign: 'left' }}>Ref No</th>
                        <th style={{ padding: '0.45rem 0.6rem', textAlign: 'left' }}>Employer</th>
                        <th style={{ padding: '0.45rem 0.6rem', textAlign: 'left' }}>Due Date</th>
                        <th style={{ padding: '0.45rem 0.6rem', textAlign: 'right' }}>Amount ({currency})</th>
                      </tr>
                    </thead>
                    <tbody>
                      {selectedItems.map(it => (
                        <tr key={it.claim_id} style={{ borderTop: '1px solid var(--border-light)' }}>
                          <td style={{ padding: '0.45rem 0.6rem', fontWeight: 700 }}>{it.candidate_name}</td>
                          <td style={{ padding: '0.45rem 0.6rem', fontFamily: 'var(--font-mono)' }}>{it.candidate_ref}</td>
                          <td style={{ padding: '0.45rem 0.6rem' }}>{it.company_name}</td>
                          <td style={{ padding: '0.45rem 0.6rem' }}>{it.due_date}</td>
                          <td style={{ padding: '0.45rem 0.6rem', textAlign: 'right', fontWeight: 700 }}>{Number(it.amount_bhd).toFixed(3)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end', fontSize: '1rem', fontWeight: 800 }}>
                  Total Invoice Amount: <span style={{ marginLeft: '0.5rem', color: 'var(--primary)' }}>{currency} {selectedTotal.toFixed(3)}</span>
                </div>

                <div>
                  <label className="form-label" style={{ fontWeight: 700, fontSize: '0.8rem' }}>Notes (Optional)</label>
                  <textarea className="input-control" rows="2" value={invoiceNotes} onChange={e => setInvoiceNotes(e.target.value)} placeholder="Billing remarks..." />
                </div>
              </div>
              <div className="modal-footer" style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
                <button type="button" className="btn btn-outline" onClick={() => setIsGenerateOpen(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? 'Generating...' : '✓ Confirm & Generate Invoice'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* View Invoice Modal */}
      {viewInvoice && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ maxWidth: '760px', width: '95vw', maxHeight: '90vh', overflowY: 'auto' }}>
            <div className="modal-header">
              <div>
                <h2 className="modal-title">🧾 Invoice {viewInvoice.invoice_no}</h2>
                <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                  Employer: <strong>{viewInvoice.company_name}</strong> &bull; Date: {viewInvoice.invoice_date} &bull; Due: {viewInvoice.due_date || viewInvoice.invoice_date}
                </div>
              </div>
              <button className="modal-close-btn" onClick={() => setViewInvoice(null)}>✕</button>
            </div>
            <div className="modal-body">
              <table className="data-table" style={{ width: '100%', fontSize: '0.82rem', borderCollapse: 'collapse' }}>
                <thead>
                  <tr style={{ background: 'var(--bg-tertiary)' }}>
                    <th style={{ padding: '0.5rem' }}>Candidate</th>
                    <th style={{ padding: '0.5rem' }}>Ref No</th>
                    <th style={{ padding: '0.5rem' }}>Employer</th>
                    <th style={{ padding: '0.5rem' }}>Due Date</th>
                    <th style={{ padding: '0.5rem', textAlign: 'right' }}>Amount ({currency})</th>
                  </tr>
                </thead>
                <tbody>
                  {(viewInvoice.items || []).map((it, idx) => (
                    <tr key={idx} style={{ borderTop: '1px solid var(--border-light)' }}>
                      <td style={{ padding: '0.5rem', fontWeight: 700 }}>{it.candidate_name}</td>
                      <td style={{ padding: '0.5rem', fontFamily: 'var(--font-mono)' }}>{it.candidate_ref}</td>
                      <td style={{ padding: '0.5rem' }}>{it.company_name}</td>
                      <td style={{ padding: '0.5rem' }}>{it.due_date}</td>
                      <td style={{ padding: '0.5rem', textAlign: 'right', fontWeight: 700 }}>{Number(it.amount_bhd || 0).toFixed(3)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div style={{ textAlign: 'right', fontWeight: 800, fontSize: '1rem', marginTop: '0.85rem' }}>
                Total: {currency} {Number(viewInvoice.total_amount_bhd || 0).toFixed(3)}
              </div>
            </div>
            <div className="modal-footer" style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
              <button type="button" className="btn btn-outline" onClick={() => handlePrintInvoice(viewInvoice)}>🖨️ Print</button>
              <button type="button" className="btn btn-primary" onClick={() => setViewInvoice(null)}>Close</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

window.InvoicesView = InvoicesView;
