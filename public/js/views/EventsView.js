/**
 * Events View - Training & Career Fair Management Studio
 * Supports dual-module operation: 'training' and 'career_fair'
 * Includes Event Creation, Attendance Tracking, Candidate Auto-Linking, Direct Registration & CSV Export
 */

const { useState, useMemo, useEffect, useRef } = React;

function EventsView({ state, moduleType = 'training' }) {
  const isTraining = moduleType === 'training';
  const moduleLabel = isTraining ? 'Training' : 'Career Fair';
  const defaultCenter = isTraining ? 'Training' : 'Career Fair';

  const { events = [], candidates = [], currentUser } = state;
  const isAdminOrSuper = currentUser?.role === 'superadmin' || currentUser?.role === 'admin';

  // Local state
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('active');
  const [selectedEvent, setSelectedEvent] = useState(null);
  const [isEventModalOpen, setIsEventModalOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState(null);
  const [isAttendeesModalOpen, setIsAttendeesModalOpen] = useState(false);
  const [attendeesEvent, setAttendeesEvent] = useState(null);
  const [attendeesList, setAttendeesList] = useState([]);
  const [loadingAttendees, setLoadingAttendees] = useState(false);
  const [isAddExistingOpen, setIsAddExistingOpen] = useState(false);
  const [candSearchQuery, setCandSearchQuery] = useState('');
  const [selectedCandidateIds, setSelectedCandidateIds] = useState([]);
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const multiSelectRef = useRef(null);
  const [addAttendeeStatus, setAddAttendeeStatus] = useState(isTraining ? 'invited' : 'attended');
  const [addAttendeeNotes, setAddAttendeeNotes] = useState('');
  const [savingAttendee, setSavingAttendee] = useState(false);
  const [exportingEventId, setExportingEventId] = useState(null);
  const [isImportRefsOpen, setIsImportRefsOpen] = useState(false);
  const [importTargetStatus, setImportTargetStatus] = useState('attended');
  const [importManualText, setImportManualText] = useState('');
  const [importFileName, setImportFileName] = useState('');
  const [importingRefs, setImportingRefs] = useState(false);
  const [importResult, setImportResult] = useState(null);

  // Close multi-select dropdown when clicking outside
  useEffect(() => {
    const handleDocClick = (e) => {
      if (multiSelectRef.current && !multiSelectRef.current.contains(e.target)) {
        setIsDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleDocClick);
    return () => document.removeEventListener('mousedown', handleDocClick);
  }, []);

  // Filter events for current module
  const moduleEvents = useMemo(() => {
    return (events || []).filter(e => {
      const type = (e.module_type || 'training').toLowerCase();
      return type === moduleType.toLowerCase();
    });
  }, [events, moduleType]);

  // Filter by search & status ('active', 'completed', 'all')
  const filteredEvents = useMemo(() => {
    return moduleEvents.filter(e => {
      const st = (e.status || 'active').toLowerCase();
      const isEvCompleted = st === 'completed';
      if (statusFilter === 'active') {
        if (isEvCompleted) return false;
      } else if (statusFilter === 'completed') {
        if (!isEvCompleted) return false;
      }
      if (search.trim()) {
        const q = search.toLowerCase();
        const matchTitle = (e.title || '').toLowerCase().includes(q);
        const matchCode = (e.event_code || '').toLowerCase().includes(q);
        const matchLoc = (e.location || '').toLowerCase().includes(q);
        const matchRem = (e.remarks || '').toLowerCase().includes(q);
        if (!matchTitle && !matchCode && !matchLoc && !matchRem) return false;
      }
      return true;
    });
  }, [moduleEvents, statusFilter, search]);

  // Statistics (Active, Completed, All, Attended Candidates)
  const stats = useMemo(() => {
    const total = moduleEvents.length;
    const completed = moduleEvents.filter(e => (e.status || '').toLowerCase() === 'completed').length;
    const active = total - completed;
    const totalAttendees = moduleEvents.reduce((acc, e) => acc + (parseInt(e.attendees_count, 10) || 0), 0);
    return { total, active, completed, totalAttendees };
  }, [moduleEvents]);

  // Load attendees for an event (silent option keeps datatable mounted without loading spinner)
  const loadAttendees = async (eventId, silent = false) => {
    if (!silent) {
      setLoadingAttendees(true);
    }
    try {
      const res = await window.api.events.getAttendees(eventId);
      setAttendeesList(res?.attendees || []);
    } catch (err) {
      window.AppStore.showNotification('Error loading attendees: ' + err.message, 'error');
    } finally {
      if (!silent) {
        setLoadingAttendees(false);
      }
    }
  };

  const handleOpenAttendees = (event) => {
    setAttendeesEvent(event);
    setIsAttendeesModalOpen(true);
    setIsImportRefsOpen(false);
    setImportResult(null);
    setImportManualText('');
    setImportFileName('');
    loadAttendees(event.id);
  };

  const handleOpenImportRefs = (targetStatus) => {
    setIsAddExistingOpen(false);
    setImportTargetStatus(isTraining ? targetStatus : 'attended');
    setImportManualText('');
    setImportFileName('');
    setImportResult(null);
    setIsImportRefsOpen(true);
  };

  const ensureXLSXLoaded = () => {
    return new Promise((resolve, reject) => {
      if (window.XLSX) return resolve(window.XLSX);
      const s = document.createElement('script');
      s.src = 'https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js';
      s.async = true;
      s.onload = () => resolve(window.XLSX);
      s.onerror = () => reject(new Error('Failed to load Excel parser'));
      document.head.appendChild(s);
    });
  };

  const isHeaderToken = (val) => {
    const clean = String(val || '').trim().toLowerCase().replace(/[\s_-]+/g, '');
    return ['refno', 'candidaterefno', 'candidateref', 'referenceno', 'reference', 'ref'].includes(clean);
  };

  const handleImportFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportFileName(file.name);
    setImportResult(null);

    try {
      const ext = file.name.split('.').pop().toLowerCase();
      let extractedRefs = [];

      if (ext === 'csv' || ext === 'txt') {
        const text = await file.text();
        const lines = text.split(/\r?\n/);
        lines.forEach((line, idx) => {
          const firstCell = line.split(',')[0].replace(/^["']|["']$/g, '').trim();
          if (!firstCell) return;
          if (idx === 0 && isHeaderToken(firstCell)) return;
          extractedRefs.push(firstCell);
        });
      } else {
        const XLSX = await ensureXLSXLoaded();
        const buf = await file.arrayBuffer();
        const wb = XLSX.read(buf, { type: 'array' });
        const firstSheet = wb.Sheets[wb.SheetNames[0]];
        const rows = XLSX.utils.sheet_to_json(firstSheet, { header: 1, defval: '' });
        rows.forEach((row, idx) => {
          const firstCell = String((Array.isArray(row) ? row[0] : '') || '').trim();
          if (!firstCell) return;
          if (idx === 0 && isHeaderToken(firstCell)) return;
          extractedRefs.push(firstCell);
        });
      }

      if (extractedRefs.length === 0) {
        window.AppStore.showNotification('No Candidate Ref Nos found in the selected file.', 'warning');
        return;
      }

      setImportManualText(extractedRefs.join('\n'));
      window.AppStore.showNotification(`Loaded ${extractedRefs.length} Ref No(s) from ${file.name}. Click "Import & Link" to process.`, 'info');
    } catch (err) {
      window.AppStore.showNotification('Error reading file: ' + err.message, 'error');
    } finally {
      e.target.value = '';
    }
  };

  const handleSubmitImportRefs = async (e) => {
    e.preventDefault();
    if (!attendeesEvent) return;
    const refNos = importManualText
      .split(/[\r\n,;]+/)
      .map(s => s.trim())
      .filter(Boolean);

    if (refNos.length === 0) {
      window.AppStore.showNotification('Please upload an Excel/CSV file or enter Candidate Ref Nos.', 'warning');
      return;
    }

    setImportingRefs(true);
    try {
      const res = await window.api.events.importRefs(attendeesEvent.id, {
        ref_nos: refNos,
        status: isTraining ? importTargetStatus : 'attended'
      });
      setImportResult(res);
      if (res.matched_count > 0) {
        await loadAttendees(attendeesEvent.id, true);
        window.AppStore.refreshData();
      }
      window.AppStore.showNotification(
        `Matched & linked ${res.matched_count} candidate(s)` + (res.mismatched_count > 0 ? ` • ${res.mismatched_count} mismatch(es)` : ''),
        res.mismatched_count > 0 ? 'warning' : 'success'
      );
    } catch (err) {
      window.AppStore.showNotification('Import failed: ' + err.message, 'error');
    } finally {
      setImportingRefs(false);
    }
  };

  const handleDownloadMismatchCSV = () => {
    if (!importResult?.mismatched?.length) return;
    const csv = '\uFEFF"Mismatched Candidate Ref No"\r\n' + importResult.mismatched.map(r => `"${String(r).replace(/"/g, '""')}"`).join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Mismatch_Refs_${attendeesEvent?.event_code || 'Event'}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 500);
  };

  // Open Create/Edit Event Modal
  const handleOpenCreateEvent = () => {
    setEditingEvent(null);
    setIsEventModalOpen(true);
  };

  const handleOpenEditEvent = (event) => {
    setEditingEvent(event);
    setIsEventModalOpen(true);
  };

  const handleDeleteEvent = async (event) => {
    const swal = window.Swal || window.swal;
    if (swal) {
      const res = await swal.fire({
        title: 'Delete Event?',
        text: `Are you sure you want to delete event "${event.title}"? All attendance links will be removed.`,
        icon: 'warning',
        showCancelButton: true,
        confirmButtonColor: '#ef4444',
        cancelButtonColor: '#64748b',
        confirmButtonText: 'Yes, Delete',
        cancelButtonText: 'Cancel'
      });
      if (!res.isConfirmed) return;
    }
    try {
      await window.api.events.delete(event.id);
      window.AppStore.showNotification(`Event "${event.title}" removed`, 'success');
      await window.AppStore.refreshData();
    } catch (err) {
      window.AppStore.showNotification('Error deleting event: ' + err.message, 'error');
    }
  };

  // Toggle Event Status between Active and Completed
  const handleToggleEventStatus = async (event, newStatus) => {
    try {
      await window.api.events.update(event.id, { status: newStatus });
      window.AppStore.showNotification(
        newStatus === 'completed' && isTraining
          ? 'Event marked as Completed. Invited candidates not marked Attended were moved to Absent.'
          : `Event marked as ${newStatus === 'completed' ? 'Completed' : 'Active'}`,
        'success'
      );
      if (attendeesEvent && Number(attendeesEvent.id) === Number(event.id)) {
        await loadAttendees(event.id, true);
      }
      await window.AppStore.refreshData();
    } catch (err) {
      window.AppStore.showNotification('Error updating event status: ' + err.message, 'error');
    }
  };

  // Add existing candidate(s) to event (supports multi-select)
  const handleAddExistingCandidate = async (e) => {
    e.preventDefault();
    if (!selectedCandidateIds.length || !attendeesEvent) return;

    setSavingAttendee(true);
    try {
      await window.api.events.addAttendee(attendeesEvent.id, {
        candidate_ids: selectedCandidateIds,
        status: addAttendeeStatus,
        notes: addAttendeeNotes.trim()
      });
      window.AppStore.showNotification(
        `${selectedCandidateIds.length} candidate${selectedCandidateIds.length === 1 ? '' : 's'} added to event successfully`,
        'success'
      );
      // Reset form fields but keep panel open so user can immediately add another batch
      setSelectedCandidateIds([]);
      setCandSearchQuery('');
      setAddAttendeeNotes('');
      setAddAttendeeStatus('attended');
      setIsAddExistingOpen(true);
      setIsDropdownOpen(false);
      // Silent load so datatable updates in place without loading spinner jump
      await loadAttendees(attendeesEvent.id, true);
      await window.AppStore.refreshData();
    } catch (err) {
      window.AppStore.showNotification('Error adding candidate(s): ' + err.message, 'error');
    } finally {
      setSavingAttendee(false);
    }
  };

  // Remove attendee from event
  const handleRemoveAttendee = async (candidateId, candName) => {
    if (!attendeesEvent) return;
    const swal = window.Swal || window.swal;
    if (swal) {
      const res = await swal.fire({
        title: 'Remove Attendee?',
        text: `Remove ${candName || 'candidate'} from this event's attendee record?`,
        icon: 'question',
        showCancelButton: true,
        confirmButtonColor: '#ef4444',
        confirmButtonText: 'Yes, Remove'
      });
      if (!res.isConfirmed) return;
    }
    try {
      await window.api.events.removeAttendee(attendeesEvent.id, candidateId);
      setAttendeesList(prev => prev.filter(a => Number(a.candidate_id) !== Number(candidateId)));
      window.AppStore.showNotification('Attendee removed', 'info');
      await loadAttendees(attendeesEvent.id, true);
      await window.AppStore.refreshData();
    } catch (err) {
      window.AppStore.showNotification('Error removing attendee: ' + err.message, 'error');
    }
  };

  // Update attendee attendance status
  const handleUpdateAttendeeStatus = async (candidateId, newStatus) => {
    if (!attendeesEvent) return;
    try {
      await window.api.events.updateAttendee(attendeesEvent.id, candidateId, { status: newStatus });
      await loadAttendees(attendeesEvent.id, true);
      window.AppStore.showNotification('Attendance status updated to ' + newStatus, 'success');
    } catch (err) {
      window.AppStore.showNotification('Error updating status: ' + err.message, 'error');
    }
  };

  // Direct Candidate Registration from Event Studio
  const handleRegisterNewCandidateFromEvent = () => {
    if (!attendeesEvent) return;
    // Launch candidate registration modal with prefilled center and eventId
    window.AppStore.openModal('NEW_CANDIDATE', {
      initialCenter: defaultCenter,
      eventId: attendeesEvent.id,
      onCandidateCreated: async () => {
        await loadAttendees(attendeesEvent.id);
        await window.AppStore.refreshData();
      }
    });
  };

  // Universal Excel-Compatible CSV Exporter (uses UTF-8 BOM, CRLF, and Blob for full Excel data fidelity)
  const downloadAttendeesExport = (filename, eventObj, list) => {
    if (!list || list.length === 0) {
      window.AppStore.showNotification('No attendees to export', 'warning');
      return;
    }

    const escapeCell = (val, isTextCode = false) => {
      if (val === null || val === undefined) return '""';
      let str = String(val).trim();
      // Replace internal newlines with space to prevent row splitting in Excel
      str = str.replace(/\r?\n|\r/g, ' ');
      // Escape double quotes
      str = str.replace(/"/g, '""');
      // For numeric-like codes (CPR, Ref, Phone) wrap in ="..." formula so Excel preserves leading zeroes and prevents formula error on +
      if (isTextCode && str && str !== '—') {
        return `"=""${str}"""`;
      }
      return `"${str}"`;
    };

    const formattedDate = eventObj?.event_date
      ? (window.formatAppDate ? window.formatAppDate(eventObj.event_date) : eventObj.event_date)
      : '—';

    const eventStatusLabel = eventObj?.status
      ? eventObj.status.charAt(0).toUpperCase() + eventObj.status.slice(1)
      : 'Active';

    const totalCandidates = list.length;

    // 1. Event Details Header Metadata Block (Key-Value rows at the top of the sheet)
    const metaLines = [
      [escapeCell(`EVENT ATTENDANCE REPORT - ${moduleLabel.toUpperCase()}`)].join(','),
      [escapeCell('Exported On:'), escapeCell(new Date().toLocaleString('en-GB'))].join(','),
      '',
      [escapeCell('--- EVENT DETAILS ---')].join(','),
      [escapeCell('Event Title:'), escapeCell(eventObj?.title || '—')].join(','),
      [escapeCell('Event Code:'), escapeCell(eventObj?.event_code || '—', true)].join(','),
      [escapeCell('Module:'), escapeCell(moduleLabel)].join(','),
      [escapeCell('Event Date:'), escapeCell(formattedDate)].join(','),
      [escapeCell('Event Time:'), escapeCell(eventObj?.event_time || '—')].join(','),
      [escapeCell('Location:'), escapeCell(eventObj?.location || '—')].join(','),
      [escapeCell('Event Status:'), escapeCell(eventStatusLabel)].join(','),
      [escapeCell('Remarks / Agenda:'), escapeCell(eventObj?.remarks || '—')].join(','),
      [escapeCell('Total Candidates:'), escapeCell(totalCandidates)].join(','),
      '',
      [escapeCell('--- CANDIDATE ATTENDEES LIST ---')].join(',')
    ];

    // 2. Candidate Table Columns
    const headers = [
      'SL No.',
      'Candidate Full Name',
      'CPR Number',
      'Candidate Ref',
      'Contact Phone',
      'Contact Email',
      'Center',
      'Education',
      'Gender',
      'Approved by Job Center',
      'Approved by Tamkeen',
      'Tamkeen Approval Date',
      'Candidate Status in Pool',
      'Attendance Status',
      'Attended / Recorded At',
      'Remarks / Notes'
    ];

    // 3. Candidate Rows (row-wise under the header)
    const rows = list.map((a, idx) => [
      escapeCell(idx + 1),
      escapeCell(a.full_name || ''),
      escapeCell(a.cpr_no || '', true),
      escapeCell(a.ref_no || '', true),
      escapeCell(a.phone || '', true),
      escapeCell(a.email || ''),
      escapeCell(a.center || defaultCenter),
      escapeCell(a.education || ''),
      escapeCell(a.gender || ''),
      escapeCell(a.approved_by_job_center || 'Yes'),
      escapeCell(a.approved_by_tamkeen || 'No'),
      escapeCell(a.tamkeen_approval_date || ''),
      escapeCell(a.candidate_status || 'registered'),
      escapeCell(a.status ? a.status.charAt(0).toUpperCase() + a.status.slice(1) : 'Attended'),
      escapeCell(a.attended_at || a.created_at || ''),
      escapeCell(a.notes || '')
    ]);

    const headerLine = headers.map(h => escapeCell(h)).join(',');
    const dataLines = rows.map(r => r.join(','));

    // Combine Header Metadata + Candidate Table
    const csvContent = '\uFEFF' + [...metaLines, headerLine, ...dataLines].join('\r\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', filename);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 500);

    window.AppStore.showNotification(`Successfully exported ${list.length} candidate(s) to Excel`, 'success');
  };

  // Export Attendees to Excel from Studio Modal
  const handleExportAttendeesCSV = () => {
    if (!attendeesList || attendeesList.length === 0) {
      window.AppStore.showNotification(`No candidates recorded for "${attendeesEvent?.title || 'this event'}" yet.`, 'warning');
      return;
    }
    const safeCode = (attendeesEvent?.event_code || 'Event').replace(/[^a-zA-Z0-9_-]/g, '_');
    const filename = `${moduleLabel.replace(/\s+/g, '_')}_${safeCode}_Attendees_${new Date().toISOString().split('T')[0]}.csv`;
    downloadAttendeesExport(filename, attendeesEvent, attendeesList);
  };

  // Direct Excel Export from Event Card for attended candidates
  const handleExportEventAttendees = async (event) => {
    setExportingEventId(event.id);
    try {
      const res = await window.api.events.getAttendees(event.id);
      const attendees = res?.attendees || [];

      if (!attendees || attendees.length === 0) {
        window.AppStore.showNotification(`No candidates recorded for "${event.title}" yet.`, 'warning');
        return;
      }

      const safeTitle = (event.title || 'Event').replace(/[^a-zA-Z0-9_-]/g, '_').substring(0, 30);
      const filename = `${moduleLabel.replace(/\s+/g, '_')}_${event.event_code || 'Event'}_${safeTitle}_Attendees.csv`;
      downloadAttendeesExport(filename, event, attendees);
    } catch (err) {
      window.AppStore.showNotification('Error exporting attendees: ' + err.message, 'error');
    } finally {
      setExportingEventId(null);
    }
  };

  // Existing candidates available to add (exclude already attending candidates)
  const existingCandidatesAvailable = useMemo(() => {
    const attendingIds = new Set(attendeesList.map(a => parseInt(a.candidate_id, 10)));
    return (candidates || []).filter(c => !attendingIds.has(parseInt(c.id, 10)));
  }, [candidates, attendeesList]);

  // Fast candidate lookup map for selected chips display
  const candidateMap = useMemo(() => {
    const map = new Map();
    (candidates || []).forEach(c => map.set(parseInt(c.id, 10), c));
    return map;
  }, [candidates]);

  // Filtered candidate options for searchable picker
  const filteredCandidatesToAdd = useMemo(() => {
    if (!candSearchQuery.trim()) return existingCandidatesAvailable;
    const q = candSearchQuery.toLowerCase().trim();
    return existingCandidatesAvailable.filter(c => {
      return (c.full_name || '').toLowerCase().includes(q) ||
             (c.cpr_no || '').toLowerCase().includes(q) ||
             (c.ref_no || '').toLowerCase().includes(q) ||
             (c.phone || '').toLowerCase().includes(q) ||
             (c.center || '').toLowerCase().includes(q);
    });
  }, [existingCandidatesAvailable, candSearchQuery]);

  // Multi-select toggle helpers
  const handleToggleCandidateSelect = (candId) => {
    const id = parseInt(candId, 10);
    setSelectedCandidateIds(prev => {
      if (prev.includes(id)) {
        return prev.filter(x => x !== id);
      } else {
        return [...prev, id];
      }
    });
  };

  const handleSelectAllFiltered = () => {
    const idsToAdd = filteredCandidatesToAdd.map(c => parseInt(c.id, 10));
    setSelectedCandidateIds(prev => {
      const set = new Set([...prev, ...idsToAdd]);
      return Array.from(set);
    });
  };

  const handleDeselectAll = () => {
    setSelectedCandidateIds([]);
  };

  const handleRemoveSelectedCandidate = (candId) => {
    const id = parseInt(candId, 10);
    setSelectedCandidateIds(prev => prev.filter(x => x !== id));
  };

  return (
    <div className="view-container">
      {/* Workforce Events Module Switcher */}
      <div style={{
        display: 'inline-flex',
        alignItems: 'center',
        background: 'var(--bg-card)',
        padding: '4px',
        borderRadius: 'var(--radius-md)',
        border: '1px solid var(--border-light)',
        marginBottom: '1rem',
        gap: '4px',
        boxShadow: 'var(--shadow-sm)'
      }}>
        <button
          type="button"
          onClick={() => isTraining ? null : window.AppStore.setActiveTab('training')}
          style={{
            padding: '0.4rem 0.85rem',
            borderRadius: 'var(--radius-sm)',
            border: 'none',
            background: isTraining ? 'var(--primary)' : 'transparent',
            color: isTraining ? '#ffffff' : 'var(--text-secondary)',
            fontWeight: 700,
            fontSize: '0.82rem',
            cursor: isTraining ? 'default' : 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '0.45rem',
            transition: 'var(--transition)'
          }}
        >
          <span>🎓</span>
          <span>Training Module</span>
        </button>

        <button
          type="button"
          onClick={() => !isTraining ? null : window.AppStore.setActiveTab('career_fair')}
          style={{
            padding: '0.4rem 0.85rem',
            borderRadius: 'var(--radius-sm)',
            border: 'none',
            background: !isTraining ? 'var(--primary)' : 'transparent',
            color: !isTraining ? '#ffffff' : 'var(--text-secondary)',
            fontWeight: 700,
            fontSize: '0.82rem',
            cursor: !isTraining ? 'default' : 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '0.45rem',
            transition: 'var(--transition)'
          }}
        >
          <span>🎪</span>
          <span>Career Fair Module</span>
        </button>
      </div>

      {/* View Header with Title, Actions & Search */}
      <div className="view-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem', marginBottom: '1.25rem' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
            <span style={{ fontSize: '1.6rem' }}>{isTraining ? '🎓' : '🎪'}</span>
            <div>
              <h1 className="view-title" style={{ margin: 0 }}>{moduleLabel} Module</h1>
              <p style={{ margin: '0.2rem 0 0', color: 'var(--text-muted)', fontSize: '0.85rem' }}>
                {isTraining 
                  ? 'Plan workforce readiness & skill-building sessions, track attended candidates, and register new talent on-site.'
                  : 'Organize recruitment fairs & direct walk-in hiring drives, view attended jobseekers, and register new candidates directly.'}
              </p>
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
          <button
            className="btn btn-primary"
            style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', padding: '0.55rem 1rem', fontWeight: 700 }}
            onClick={handleOpenCreateEvent}
          >
            <span>➕</span>
            <span>Create {moduleLabel} Event</span>
          </button>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="card" style={{ padding: '0.85rem 1rem', marginBottom: '1.25rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.85rem' }}>
        {/* Status Filter Tabs: Active, Completed, All */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', overflowX: 'auto' }}>
          {[
            { id: 'active', label: '🟢 Active Events', count: stats.active },
            { id: 'completed', label: '✅ Completed Events', count: stats.completed },
            { id: 'all', label: '📋 All Events', count: stats.total }
          ].map(tab => (
            <button
              key={tab.id}
              onClick={() => setStatusFilter(tab.id)}
              style={{
                padding: '0.45rem 0.95rem',
                borderRadius: 'var(--radius-sm)',
                border: '1px solid',
                borderColor: statusFilter === tab.id ? 'var(--primary)' : 'var(--border-light)',
                background: statusFilter === tab.id ? 'var(--primary)' : 'transparent',
                color: statusFilter === tab.id ? '#fff' : 'var(--text-primary)',
                fontWeight: 700,
                fontSize: '0.82rem',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '0.45rem',
                transition: 'all 0.15s ease'
              }}
            >
              <span>{tab.label}</span>
              <span style={{
                background: statusFilter === tab.id ? 'rgba(255,255,255,0.25)' : 'var(--bg-tertiary)',
                color: statusFilter === tab.id ? '#fff' : 'var(--text-muted)',
                padding: '0.1rem 0.45rem',
                borderRadius: '10px',
                fontSize: '0.72rem',
                fontWeight: 800
              }}>
                {tab.count}
              </span>
            </button>
          ))}
        </div>

        {/* Search input */}
        <div style={{ position: 'relative', minWidth: '260px' }}>
          <span style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }}>🔍</span>
          <input
            type="text"
            className="input-control"
            placeholder={`Search ${moduleLabel} events...`}
            value={search}
            onChange={e => setSearch(e.target.value)}
            style={{ paddingLeft: '2.2rem', margin: 0, height: '36px', fontSize: '0.82rem' }}
          />
        </div>
      </div>

      {/* Events Cards Grid */}
      {filteredEvents.length === 0 ? (
        <div className="card" style={{ padding: '3.5rem 1rem', textAlign: 'center' }}>
          <div style={{ fontSize: '3rem', marginBottom: '0.75rem' }}>{isTraining ? '📚' : '🎪'}</div>
          <h3 style={{ fontSize: '1.1rem', fontWeight: 800, margin: '0 0 0.4rem' }}>No {moduleLabel} Events Found</h3>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', maxWidth: '450px', margin: '0 auto 1.25rem' }}>
            {search || statusFilter !== 'all' 
              ? 'No events match your selected filters. Try clearing search filters.'
              : `Start by creating your first ${moduleLabel.toLowerCase()} event to organize registrations and track attending candidates.`}
          </p>
          <button className="btn btn-primary btn-sm" onClick={handleOpenCreateEvent}>
            ➕ Create New {moduleLabel} Event
          </button>
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(350px, 1fr))', gap: '1.25rem' }}>
          {filteredEvents.map(event => {
            const attendeesCount = parseInt(event.attendees_count, 10) || 0;
            const isCompleted = (event.status || '').toLowerCase() === 'completed';
            const statusColor = isCompleted ? '#8b5cf6' : '#10b981';
            const statusLabel = isCompleted ? 'Completed' : 'Active';
            const statusIcon = isCompleted ? '✅' : '🟢';

            return (
              <div
                key={event.id}
                className="card"
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  borderRadius: 'var(--radius-md)',
                  border: '1px solid var(--border-light)',
                  padding: '1.25rem',
                  transition: 'transform 0.15s ease, box-shadow 0.15s ease'
                }}
              >
                <div>
                  {/* Card Header: Code & Status */}
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
                    <span style={{
                      background: 'rgba(37,99,235,0.08)',
                      color: 'var(--primary)',
                      padding: '0.2rem 0.55rem',
                      borderRadius: 'var(--radius-sm)',
                      fontSize: '0.72rem',
                      fontWeight: 800,
                      fontFamily: 'monospace'
                    }}>
                      {event.event_code}
                    </span>

                    <span style={{
                      background: `${statusColor}18`,
                      color: statusColor,
                      padding: '0.2rem 0.6rem',
                      borderRadius: '12px',
                      fontSize: '0.72rem',
                      fontWeight: 800,
                      textTransform: 'uppercase',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.3rem'
                    }}>
                      <span>{statusIcon}</span>
                      <span>{statusLabel}</span>
                    </span>
                  </div>

                  {/* Event Title */}
                  <h3 style={{ fontSize: '1rem', fontWeight: 800, margin: '0 0 0.65rem', color: 'var(--text-primary)', lineHeight: 1.3 }}>
                    {event.title}
                  </h3>

                  {/* Date, Time & Location Details */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem', fontSize: '0.82rem', color: 'var(--text-secondary)', marginBottom: '0.85rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                      <span style={{ color: 'var(--primary)' }}>📅</span>
                      <strong style={{ color: 'var(--text-primary)' }}>{window.formatAppDate(event.event_date)}</strong>
                      {event.event_time && (
                        <span style={{ color: 'var(--text-muted)' }}>• {event.event_time}</span>
                      )}
                    </div>

                    <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.45rem' }}>
                      <span style={{ color: '#ef4444' }}>📍</span>
                      <span style={{ fontWeight: 600 }}>{event.location}</span>
                    </div>

                    {event.remarks && (
                      <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', background: 'var(--bg-tertiary)', padding: '0.45rem 0.65rem', borderRadius: 'var(--radius-sm)', marginTop: '0.25rem', lineHeight: 1.4 }}>
                        {event.remarks}
                      </div>
                    )}
                  </div>
                </div>

                {/* Card Footer: Attendees pill & Action buttons */}
                <div style={{ borderTop: '1px solid var(--border-light)', paddingTop: '0.85rem', marginTop: '0.5rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
                  <button
                    className="btn btn-sm"
                    onClick={() => handleOpenAttendees(event)}
                    style={{
                      background: attendeesCount > 0 ? 'rgba(16,185,129,0.12)' : 'var(--bg-tertiary)',
                      color: attendeesCount > 0 ? '#059669' : 'var(--text-secondary)',
                      border: '1px solid',
                      borderColor: attendeesCount > 0 ? 'rgba(16,185,129,0.3)' : 'var(--border-light)',
                      borderRadius: 'var(--radius-sm)',
                      fontWeight: 700,
                      fontSize: '0.78rem',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.4rem',
                      cursor: 'pointer'
                    }}
                    title="View attendee details & register talent"
                  >
                    <span>👥</span>
                    <span>{attendeesCount} Candidate{attendeesCount === 1 ? '' : 's'}</span>
                    <span style={{ fontSize: '0.7rem' }}>→</span>
                  </button>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                    {/* Quick Toggle Active / Completed */}
                    {isCompleted ? (
                      <button
                        className="btn btn-outline btn-sm"
                        onClick={() => handleToggleEventStatus(event, 'active')}
                        title="Reopen event as active"
                        style={{ padding: '0.35rem 0.65rem', fontSize: '0.74rem', color: '#0284c7', borderColor: '#38bdf8', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.3rem' }}
                      >
                        <span>🔄</span>
                        <span>Mark Active</span>
                      </button>
                    ) : (
                      <button
                        className="btn btn-outline btn-sm"
                        onClick={() => handleToggleEventStatus(event, 'completed')}
                        title="Mark event as completed"
                        style={{ padding: '0.35rem 0.65rem', fontSize: '0.74rem', color: '#059669', borderColor: '#34d399', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.3rem' }}
                      >
                        <span>✓</span>
                        <span>Mark Completed</span>
                      </button>
                    )}

                    {/* Export Button with Icon, Label & Tooltip */}
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      onClick={() => handleExportEventAttendees(event)}
                      disabled={exportingEventId === event.id}
                      title={`Export candidate attendees for "${event.title}" to CSV`}
                      style={{
                        padding: '0.35rem 0.65rem',
                        fontSize: '0.74rem',
                        fontWeight: 700,
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.3rem',
                        color: attendeesCount > 0 ? '#059669' : 'var(--text-muted)',
                        borderColor: attendeesCount > 0 ? 'rgba(16,185,129,0.45)' : 'var(--border-light)',
                        background: attendeesCount > 0 ? 'rgba(16,185,129,0.08)' : 'transparent',
                        cursor: 'pointer'
                      }}
                      aria-label="Export"
                    >
                      <span>{exportingEventId === event.id ? '⏳' : '📥'}</span>
                      <span>Export</span>
                    </button>

                    <button
                      className="btn btn-outline btn-sm"
                      onClick={() => handleOpenEditEvent(event)}
                      title="Edit event"
                      style={{ padding: '0.35rem 0.6rem', fontSize: '0.75rem' }}
                    >
                      ✏️
                    </button>
                    {isAdminOrSuper && (
                      <button
                        className="btn btn-outline btn-sm"
                        onClick={() => handleDeleteEvent(event)}
                        title="Delete event"
                        style={{ padding: '0.35rem 0.6rem', fontSize: '0.75rem', color: 'var(--danger)' }}
                      >
                        🗑️
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ==================== CREATE / EDIT EVENT MODAL ==================== */}
      {isEventModalOpen && (
        <EventFormModal
          moduleType={moduleType}
          moduleLabel={moduleLabel}
          event={editingEvent}
          onClose={() => setIsEventModalOpen(false)}
          onSaved={async () => {
            setIsEventModalOpen(false);
            await window.AppStore.refreshData();
          }}
        />
      )}

      {/* ==================== EVENT ATTENDEES STUDIO MODAL ==================== */}
      {isAttendeesModalOpen && attendeesEvent && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ width: '96vw', maxWidth: '1440px', maxHeight: '94vh', overflowY: 'auto' }}>
            <div className="modal-header" style={{ borderBottom: '1px solid var(--border-light)', paddingBottom: '0.85rem' }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.2rem' }}>
                  <span style={{
                    background: 'rgba(37,99,235,0.1)',
                    color: 'var(--primary)',
                    padding: '0.15rem 0.5rem',
                    borderRadius: '4px',
                    fontSize: '0.72rem',
                    fontWeight: 800,
                    fontFamily: 'monospace'
                  }}>
                    {attendeesEvent.event_code}
                  </span>
                  <h2 className="modal-title" style={{ margin: 0, fontSize: '1.15rem' }}>
                    {attendeesEvent.title}
                  </h2>
                </div>
                <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', display: 'flex', gap: '1rem', flexWrap: 'wrap' }}>
                  <span>📅 <strong>{window.formatAppDate(attendeesEvent.event_date)}</strong></span>
                  {attendeesEvent.event_time && <span>⏰ {attendeesEvent.event_time}</span>}
                  <span>📍 {attendeesEvent.location}</span>
                </div>
              </div>
              <button className="modal-close-btn" onClick={() => setIsAttendeesModalOpen(false)}>✕</button>
            </div>

            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              
              {/* Top Studio Action Bar */}
              <div style={{
                background: 'var(--bg-tertiary)',
                padding: '0.85rem 1rem',
                borderRadius: 'var(--radius-md)',
                border: '1px solid var(--border-light)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '0.75rem'
              }}>
                <div>
                  <div style={{ fontSize: '0.88rem', fontWeight: 800, color: 'var(--text-primary)' }}>
                    Attending Candidates Pool ({attendeesList.length})
                  </div>
                  <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                    Track attending talent, record status, or perform instant on-site registrations
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                  {/* Button 1: Direct On-Site Candidate Registration */}
                  <button
                    className="btn btn-primary btn-sm"
                    style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontWeight: 700 }}
                    onClick={handleRegisterNewCandidateFromEvent}
                    title={`Register a new candidate in the system with Center prefilled to ${defaultCenter}`}
                  >
                    <span>➕</span>
                    <span>Register New Candidate</span>
                  </button>

                  {/* Button 2: Add Existing Candidates from Pool (Manual) */}
                  <button
                    className="btn btn-outline btn-sm"
                    style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontWeight: 700 }}
                    onClick={() => {
                      setIsImportRefsOpen(false);
                      setIsAddExistingOpen(true);
                      setCandSearchQuery('');
                      setSelectedCandidateIds([]);
                      setAddAttendeeStatus(isTraining ? 'invited' : 'attended');
                      setIsDropdownOpen(false);
                    }}
                  >
                    <span>👥</span>
                    <span>Add Existing Candidates</span>
                  </button>

                  {/* Button 3a (Training Only): Import Invited Candidates by Ref No */}
                  {isTraining && (
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontWeight: 700, borderColor: '#7c3aed', color: '#7c3aed' }}
                      onClick={() => handleOpenImportRefs('invited')}
                      title="Import or enter Candidate Ref Nos for Invited list"
                    >
                      <span>📩</span>
                      <span>Import Invited (Ref No)</span>
                    </button>
                  )}

                  {/* Button 3b: Import Attended Candidates by Ref No */}
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontWeight: 700, borderColor: '#059669', color: '#059669' }}
                    onClick={() => handleOpenImportRefs('attended')}
                    title="Import or enter Candidate Ref Nos for Attended list"
                  >
                    <span>📥</span>
                    <span>Import Attended (Ref No)</span>
                  </button>

                  {/* Button 4: Export Attendees to Excel */}
                  <button
                    className="btn btn-outline btn-sm"
                    style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontWeight: 700 }}
                    onClick={handleExportAttendeesCSV}
                    title="Export attendees list to Excel (.csv)"
                  >
                    <span>📊</span>
                    <span>Export to Excel</span>
                  </button>
                </div>
              </div>

              {/* Import by Candidate Ref No (Excel / CSV + Manual Entry) & Mismatch Report */}
              {isImportRefsOpen && (
                <form
                  onSubmit={handleSubmitImportRefs}
                  style={{
                    background: 'var(--bg-secondary)',
                    border: `2px solid ${importTargetStatus === 'invited' ? '#7c3aed' : '#059669'}`,
                    borderRadius: 'var(--radius-lg)',
                    padding: '1rem 1.15rem',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.85rem'
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
                    <div>
                      <h4 style={{ margin: 0, fontSize: '0.92rem', fontWeight: 800, color: importTargetStatus === 'invited' ? '#7c3aed' : '#059669', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                        <span>{importTargetStatus === 'invited' ? '📩' : '📥'}</span>
                        <span>
                          {importTargetStatus === 'invited'
                            ? 'Import Invited Candidates (by Candidate Ref No)'
                            : `Import Attended Candidates (by Candidate Ref No)`}
                        </span>
                      </h4>
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                        Upload an Excel (.xlsx / .xls) or CSV file containing Candidate Ref Nos (e.g. JCP/26/10256), or enter them manually below.
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      onClick={() => setIsImportRefsOpen(false)}
                    >
                      ✕ Close
                    </button>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '0.85rem' }}>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                      <label className="form-label" style={{ fontWeight: 700, fontSize: '0.8rem', margin: 0 }}>
                        Upload Excel / CSV (Ref No Column)
                      </label>
                      <label
                        className="btn btn-outline btn-sm"
                        style={{
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: '0.4rem',
                          padding: '0.55rem 0.85rem',
                          background: 'var(--bg-card)',
                          fontWeight: 700
                        }}
                      >
                        <span>📁</span>
                        <span>{importFileName ? `Selected: ${importFileName}` : 'Choose Excel / CSV File'}</span>
                        <input
                          type="file"
                          accept=".xlsx,.xls,.csv,.txt"
                          style={{ display: 'none' }}
                          onChange={handleImportFileChange}
                        />
                      </label>
                      <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                        First column should contain Candidate Ref No. Header row (e.g. "Ref No") is skipped automatically.
                      </div>
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', flexWrap: 'wrap' }}>
                        <label className="form-label" style={{ fontWeight: 700, fontSize: '0.8rem', margin: 0 }}>
                          Manual Entry / Preview Ref Nos (one per line or comma-separated)
                        </label>
                        {isTraining && (
                          <select
                            className="select-control"
                            value={importTargetStatus}
                            onChange={e => setImportTargetStatus(e.target.value)}
                            style={{ width: 'auto', padding: '0.2rem 0.55rem', fontSize: '0.78rem', fontWeight: 700 }}
                            title="Target status for imported/manual candidates"
                          >
                            <option value="invited">📩 Invited</option>
                            <option value="attended">✓ Attended</option>
                            <option value="absent">✕ Absent</option>
                          </select>
                        )}
                      </div>
                      <textarea
                        className="input-control"
                        rows="4"
                        placeholder={'JCP/26/1001\nJCP/26/1002\nJCP/26/1003'}
                        value={importManualText}
                        onChange={e => setImportManualText(e.target.value)}
                        style={{ fontFamily: 'var(--font-mono)', fontSize: '0.8rem', padding: '0.5rem 0.65rem' }}
                      />
                    </div>
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      onClick={() => { setImportManualText(''); setImportFileName(''); setImportResult(null); }}
                    >
                      Clear
                    </button>
                    <button
                      type="submit"
                      className="btn btn-primary btn-sm"
                      disabled={importingRefs}
                      style={{ fontWeight: 700 }}
                    >
                      {importingRefs
                        ? 'Processing...'
                        : `✓ Link as ${importTargetStatus === 'invited' ? 'Invited' : (importTargetStatus === 'absent' ? 'Absent' : 'Attended')}`}
                    </button>
                  </div>

                  {/* Match & Mismatch Result Report */}
                  {importResult && (
                    <div style={{
                      background: 'var(--bg-card)',
                      border: '1px solid var(--border-light)',
                      borderRadius: 'var(--radius-md)',
                      padding: '0.85rem 1rem',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.65rem'
                    }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
                        <span className="badge badge-success" style={{ fontSize: '0.78rem', fontWeight: 800 }}>
                          ✓ Matched & Linked: {importResult.matched_count}
                        </span>
                        <span
                          className={`badge ${importResult.mismatched_count > 0 ? 'badge-danger' : 'badge-neutral'}`}
                          style={{ fontSize: '0.78rem', fontWeight: 800 }}
                        >
                          ⚠️ Mismatched (Not in DB): {importResult.mismatched_count}
                        </span>
                      </div>

                      {importResult.mismatched_count > 0 && (
                        <div style={{
                          background: 'rgba(239, 68, 68, 0.06)',
                          border: '1px solid rgba(239, 68, 68, 0.25)',
                          borderRadius: '6px',
                          padding: '0.65rem 0.85rem'
                        }}>
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.45rem' }}>
                            <strong style={{ fontSize: '0.8rem', color: '#dc2626' }}>
                              Mismatch List — Ref Nos Not Found in Candidate Master ({importResult.mismatched_count})
                            </strong>
                            <div style={{ display: 'flex', gap: '0.4rem' }}>
                              <button
                                type="button"
                                className="btn btn-outline btn-sm"
                                style={{ fontSize: '0.72rem', padding: '0.15rem 0.5rem' }}
                                onClick={() => {
                                  navigator.clipboard?.writeText(importResult.mismatched.join('\n'));
                                  window.AppStore.showNotification('Mismatch list copied to clipboard', 'info');
                                }}
                              >
                                📋 Copy List
                              </button>
                              <button
                                type="button"
                                className="btn btn-outline btn-sm"
                                style={{ fontSize: '0.72rem', padding: '0.15rem 0.5rem' }}
                                onClick={handleDownloadMismatchCSV}
                              >
                                ⬇️ Download Mismatch CSV
                              </button>
                            </div>
                          </div>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem', maxHeight: '120px', overflowY: 'auto' }}>
                            {importResult.mismatched.map((ref, i) => (
                              <span
                                key={i}
                                style={{
                                  fontFamily: 'var(--font-mono)',
                                  fontSize: '0.74rem',
                                  fontWeight: 700,
                                  padding: '0.15rem 0.45rem',
                                  borderRadius: '4px',
                                  background: '#ffffff',
                                  border: '1px solid rgba(239, 68, 68, 0.35)',
                                  color: '#b91c1c'
                                }}
                              >
                                {ref}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </form>
              )}

              {/* Add Existing Candidate Picker Sub-Panel (Enhanced Visibility & Textarea Notes) */}
              {isAddExistingOpen && (
                <form
                  onSubmit={handleAddExistingCandidate}
                  style={{
                    background: 'var(--bg-secondary)',
                    border: '2px solid var(--primary)',
                    borderRadius: 'var(--radius-lg)',
                    boxShadow: '0 4px 20px rgba(37, 99, 235, 0.15)',
                    overflow: 'visible',
                    marginBottom: '0.5rem',
                    transition: 'var(--transition)'
                  }}
                >
                  {/* High-Visibility Header Bar */}
                  <div style={{
                    background: 'linear-gradient(90deg, rgba(37, 99, 235, 0.12) 0%, rgba(37, 99, 235, 0.05) 100%)',
                    borderBottom: '1px solid rgba(37, 99, 235, 0.2)',
                    padding: '0.75rem 1rem',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    borderTopLeftRadius: 'calc(var(--radius-lg) - 2px)',
                    borderTopRightRadius: 'calc(var(--radius-lg) - 2px)'
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
                      <span style={{ fontSize: '1.15rem' }}>👤</span>
                      <div>
                        <strong style={{ fontSize: '0.92rem', color: 'var(--primary)', fontWeight: 800 }}>
                          Link Candidate to this {moduleLabel} Event
                        </strong>
                        <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                          Search candidates from the national pool, set their attendance status, and record notes
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      style={{
                        background: 'var(--bg-tertiary)',
                        border: '1px solid var(--border-light)',
                        borderRadius: 'var(--radius-sm)',
                        width: '26px',
                        height: '26px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        cursor: 'pointer',
                        fontSize: '0.85rem',
                        color: 'var(--text-muted)'
                      }}
                      onClick={() => setIsAddExistingOpen(false)}
                      title="Close"
                    >
                      ✕
                    </button>
                  </div>

                  <div style={{ padding: '1rem 1.15rem', display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                    {/* Row 1: Searchable Multi-Select Candidate Picker + Attendance Status */}
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '1rem', alignItems: 'start' }}>
                      
                      {/* Searchable Multi-Select Dropdown Component */}
                      <div ref={multiSelectRef} style={{ position: 'relative' }}>
                        <label className="form-label" style={{ fontWeight: 700, fontSize: '0.82rem', marginBottom: '0.35rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <span>Search & Select Candidates *</span>
                          <span style={{ fontSize: '0.72rem', color: selectedCandidateIds.length > 0 ? 'var(--primary)' : 'var(--text-muted)', fontWeight: 700 }}>
                            {selectedCandidateIds.length} selected ({existingCandidatesAvailable.length} in pool)
                          </span>
                        </label>

                        {/* Interactive Dropdown Trigger Box */}
                        <div
                          onClick={() => setIsDropdownOpen(prev => !prev)}
                          style={{
                            minHeight: '38px',
                            padding: '0.45rem 0.75rem',
                            borderRadius: 'var(--radius-sm)',
                            border: '1px solid',
                            borderColor: isDropdownOpen ? 'var(--primary)' : (selectedCandidateIds.length > 0 ? 'var(--primary)' : 'var(--border-light)'),
                            background: 'var(--bg-card)',
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: '0.5rem',
                            transition: 'all 0.15s ease',
                            boxShadow: isDropdownOpen ? '0 0 0 3px rgba(37,99,235,0.15)' : 'none'
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap', flex: 1, overflow: 'hidden' }}>
                            {selectedCandidateIds.length === 0 ? (
                              <span style={{ color: 'var(--text-muted)', fontSize: '0.82rem' }}>
                                👥 {existingCandidatesAvailable.length > 0
                                     ? `Click to search and select candidates (${existingCandidatesAvailable.length} available in pool)...`
                                     : 'All candidates in the pool are already attending this event'}
                              </span>
                            ) : (
                              <>
                                <span style={{
                                  background: 'rgba(37,99,235,0.12)',
                                  color: 'var(--primary)',
                                  padding: '0.15rem 0.55rem',
                                  borderRadius: '12px',
                                  fontSize: '0.74rem',
                                  fontWeight: 800
                                }}>
                                  ✓ {selectedCandidateIds.length} Selected
                                </span>
                                {selectedCandidateIds.slice(0, 2).map(id => {
                                  const c = candidateMap.get(id);
                                  return (
                                    <span
                                      key={id}
                                      style={{
                                        background: 'var(--bg-tertiary)',
                                        border: '1px solid var(--border-light)',
                                        padding: '0.1rem 0.45rem',
                                        borderRadius: '4px',
                                        fontSize: '0.73rem',
                                        fontWeight: 600,
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                        gap: '0.25rem',
                                        whiteSpace: 'nowrap'
                                      }}
                                    >
                                      <span>{c?.full_name || `Candidate #${id}`}</span>
                                      <span
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          handleRemoveSelectedCandidate(id);
                                        }}
                                        style={{ color: 'var(--text-muted)', fontWeight: 800, cursor: 'pointer' }}
                                        title="Remove"
                                      >
                                        ✕
                                      </span>
                                    </span>
                                  );
                                })}
                                {selectedCandidateIds.length > 2 && (
                                  <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontWeight: 700 }}>
                                    +{selectedCandidateIds.length - 2} more
                                  </span>
                                )}
                              </>
                            )}
                          </div>

                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                            {selectedCandidateIds.length > 0 && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleDeselectAll();
                                }}
                                style={{
                                  background: 'none',
                                  border: 'none',
                                  color: 'var(--text-muted)',
                                  fontSize: '0.72rem',
                                  cursor: 'pointer',
                                  padding: '0.1rem 0.3rem',
                                  fontWeight: 600
                                }}
                                title="Clear all selections"
                              >
                                Clear
                              </button>
                            )}
                            <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', transform: isDropdownOpen ? 'rotate(180deg)' : 'none', transition: 'transform 0.15s ease' }}>
                              ▼
                            </span>
                          </div>
                        </div>

                        {/* Dropdown Menu Popover */}
                        {isDropdownOpen && (
                          <div style={{
                            position: 'absolute',
                            top: '100%',
                            left: 0,
                            right: 0,
                            zIndex: 1050,
                            marginTop: '4px',
                            background: 'var(--bg-card)',
                            border: '1px solid var(--border-light)',
                            borderRadius: 'var(--radius-md)',
                            boxShadow: 'var(--shadow-xl)',
                            overflow: 'hidden'
                          }}>
                            {/* Dropdown Search Box & Quick Actions */}
                            <div style={{
                              padding: '0.65rem 0.75rem',
                              background: 'var(--bg-tertiary)',
                              borderBottom: '1px solid var(--border-light)'
                            }}>
                              <div style={{ position: 'relative', marginBottom: '0.45rem' }}>
                                <span style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)', fontSize: '0.8rem' }}>
                                  🔍
                                </span>
                                <input
                                  type="text"
                                  className="input-control"
                                  autoFocus
                                  placeholder="Type CPR number, name, reference, phone, or center..."
                                  value={candSearchQuery}
                                  onChange={e => setCandSearchQuery(e.target.value)}
                                  onClick={e => e.stopPropagation()}
                                  style={{ paddingLeft: '2rem', height: '34px', fontSize: '0.82rem', margin: 0, background: 'var(--bg-card)' }}
                                />
                                {candSearchQuery && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setCandSearchQuery('');
                                    }}
                                    style={{
                                      position: 'absolute',
                                      right: '8px',
                                      top: '50%',
                                      transform: 'translateY(-50%)',
                                      background: 'none',
                                      border: 'none',
                                      cursor: 'pointer',
                                      color: 'var(--text-muted)',
                                      fontSize: '0.75rem'
                                    }}
                                  >
                                    ✕
                                  </button>
                                )}
                              </div>

                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.74rem' }}>
                                <div style={{ display: 'flex', gap: '0.5rem' }}>
                                  <button
                                    type="button"
                                    onClick={e => {
                                      e.stopPropagation();
                                      handleSelectAllFiltered();
                                    }}
                                    className="btn btn-outline btn-sm"
                                    style={{ padding: '0.15rem 0.5rem', fontSize: '0.72rem', fontWeight: 700 }}
                                  >
                                    ☑ Select All Filtered ({filteredCandidatesToAdd.length})
                                  </button>
                                  {selectedCandidateIds.length > 0 && (
                                    <button
                                      type="button"
                                      onClick={e => {
                                        e.stopPropagation();
                                        handleDeselectAll();
                                      }}
                                      className="btn btn-outline btn-sm"
                                      style={{ padding: '0.15rem 0.5rem', fontSize: '0.72rem' }}
                                    >
                                      ☐ Deselect All
                                    </button>
                                  )}
                                </div>

                                <span style={{ color: 'var(--text-muted)', fontWeight: 600 }}>
                                  {filteredCandidatesToAdd.length} in talent pool
                                </span>
                              </div>
                            </div>

                            {/* Scrollable List with Checkboxes */}
                            <div className="candidate-dropdown-scroll" style={{ maxHeight: '260px', overflowY: 'auto', overflowX: 'hidden' }}>
                              {filteredCandidatesToAdd.length === 0 ? (
                                <div style={{ padding: '1.5rem', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.82rem' }}>
                                  {candSearchQuery 
                                    ? `No candidates found matching "${candSearchQuery}"`
                                    : 'All candidates in the pool are already attending this event!'}
                                </div>
                              ) : (
                                filteredCandidatesToAdd.map(c => {
                                  const cId = parseInt(c.id, 10);
                                  const isSelected = selectedCandidateIds.includes(cId);

                                  return (
                                    <div
                                      key={c.id}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleToggleCandidateSelect(cId);
                                      }}
                                      style={{
                                        padding: '0.55rem 0.85rem',
                                        display: 'flex',
                                        alignItems: 'center',
                                        gap: '0.65rem',
                                        cursor: 'pointer',
                                        borderBottom: '1px solid var(--border-light)',
                                        background: isSelected ? 'rgba(37, 99, 235, 0.08)' : 'transparent',
                                        transition: 'background 0.1s ease'
                                      }}
                                    >
                                      <input
                                        type="checkbox"
                                        checked={isSelected}
                                        onChange={() => {}} // Controlled by row click
                                        style={{ cursor: 'pointer', width: '15px', height: '15px' }}
                                      />

                                      <div style={{ flex: 1, minWidth: 0 }}>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                                          <strong style={{ fontSize: '0.84rem', color: isSelected ? 'var(--primary)' : 'var(--text-primary)' }}>
                                            {c.full_name}
                                          </strong>
                                          <span style={{
                                            fontFamily: 'monospace',
                                            fontWeight: 700,
                                            fontSize: '0.74rem',
                                            background: 'var(--bg-tertiary)',
                                            padding: '0.05rem 0.35rem',
                                            borderRadius: '3px',
                                            color: 'var(--text-secondary)'
                                          }}>
                                            CPR: {c.cpr_no || '—'}
                                          </span>
                                          {c.center && (
                                            <span style={{
                                              fontSize: '0.7rem',
                                              color: '#4f46e5',
                                              background: 'rgba(99,102,241,0.1)',
                                              padding: '0.05rem 0.35rem',
                                              borderRadius: '3px',
                                              fontWeight: 600
                                            }}>
                                              🏬 {c.center}
                                            </span>
                                          )}
                                          {(() => {
                                            const isJc = c.approved_by_job_center === true || String(c.approved_by_job_center || 'Yes').toLowerCase() === 'yes';
                                            const isTamkeen = c.approved_by_tamkeen === true || String(c.approved_by_tamkeen || '').toLowerCase() === 'yes';
                                            if (isJc && isTamkeen) {
                                              return (
                                                <span style={{
                                                  fontSize: '0.68rem',
                                                  fontWeight: 700,
                                                  color: '#059669',
                                                  background: 'rgba(16, 185, 129, 0.12)',
                                                  border: '1px solid rgba(16, 185, 129, 0.35)',
                                                  padding: '0.05rem 0.35rem',
                                                  borderRadius: '3px'
                                                }} title="Approved by both Job Center & Tamkeen">
                                                  ✓ Both Approved
                                                </span>
                                              );
                                            }
                                            if (isJc) {
                                              return (
                                                <span style={{
                                                  fontSize: '0.68rem',
                                                  fontWeight: 700,
                                                  color: '#d97706',
                                                  background: 'rgba(245, 158, 11, 0.14)',
                                                  border: '1px solid rgba(245, 158, 11, 0.35)',
                                                  padding: '0.05rem 0.35rem',
                                                  borderRadius: '3px'
                                                }} title="Approved by Job Center only (Tamkeen Pending)">
                                                  🏬 Job Center Only
                                                </span>
                                              );
                                            }
                                            return null;
                                          })()}
                                        </div>

                                        <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', display: 'flex', gap: '0.65rem', marginTop: '0.15rem' }}>
                                          <span>Ref: {c.ref_no}</span>
                                          {c.phone && <span>📞 {c.phone}</span>}
                                          {c.education && <span>🎓 {c.education}</span>}
                                        </div>
                                      </div>
                                    </div>
                                  );
                                })
                              )}
                            </div>

                            {/* Dropdown Footer */}
                            <div style={{
                              padding: '0.5rem 0.75rem',
                              background: 'var(--bg-tertiary)',
                              borderTop: '1px solid var(--border-light)',
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center'
                            }}>
                              <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                                Tip: Click candidates to multi-select
                              </span>
                              <button
                                type="button"
                                className="btn btn-primary btn-sm"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setIsDropdownOpen(false);
                                }}
                                style={{ padding: '0.25rem 0.75rem', fontSize: '0.75rem', fontWeight: 700 }}
                              >
                                Done ({selectedCandidateIds.length})
                              </button>
                            </div>
                          </div>
                        )}

                        {/* Selected Candidates Preview Chips List */}
                        {selectedCandidateIds.length > 0 && (
                          <div style={{
                            display: 'flex',
                            flexWrap: 'wrap',
                            gap: '0.35rem',
                            marginTop: '0.5rem',
                            maxHeight: '90px',
                            overflowY: 'auto',
                            padding: '0.35rem',
                            background: 'var(--bg-tertiary)',
                            borderRadius: 'var(--radius-sm)',
                            border: '1px dashed var(--border-light)'
                          }}>
                            {selectedCandidateIds.map(id => {
                              const c = candidateMap.get(id);
                              return (
                                <span
                                  key={id}
                                  style={{
                                    background: 'var(--bg-card)',
                                    border: '1px solid var(--border-light)',
                                    padding: '0.15rem 0.5rem',
                                    borderRadius: '12px',
                                    fontSize: '0.73rem',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '0.35rem',
                                    boxShadow: '0 1px 2px rgba(0,0,0,0.05)'
                                  }}
                                >
                                  <strong>{c?.full_name || `Candidate #${id}`}</strong>
                                  <span style={{ fontFamily: 'monospace', fontSize: '0.68rem', color: 'var(--text-muted)' }}>
                                    ({c?.cpr_no || id})
                                  </span>
                                  <span
                                    onClick={() => handleRemoveSelectedCandidate(id)}
                                    style={{
                                      cursor: 'pointer',
                                      color: 'var(--danger)',
                                      fontWeight: 800,
                                      marginLeft: '2px',
                                      fontSize: '0.75rem'
                                    }}
                                    title="Deselect"
                                  >
                                    ✕
                                  </span>
                                </span>
                              );
                            })}
                          </div>
                        )}
                      </div>

                      {/* Column 2: Attendance Status */}
                      <div>
                        <label className="form-label" style={{ fontWeight: 700, fontSize: '0.82rem', marginBottom: '0.35rem' }}>
                          Attendance Status *
                        </label>
                        {isTraining ? (
                          <select
                            className="select-control"
                            value={addAttendeeStatus}
                            onChange={e => setAddAttendeeStatus(e.target.value)}
                            style={{ height: '38px', fontSize: '0.84rem', fontWeight: 700 }}
                          >
                            <option value="invited">📩 Invited (Default)</option>
                            <option value="attended">✓ Attended (Present on-site)</option>
                            <option value="absent">✕ Absent (Did not attend)</option>
                          </select>
                        ) : (
                          <div style={{
                            height: '38px',
                            display: 'flex',
                            alignItems: 'center',
                            padding: '0 0.75rem',
                            borderRadius: 'var(--radius-sm, 6px)',
                            background: 'rgba(16, 185, 129, 0.1)',
                            border: '1px solid rgba(16, 185, 129, 0.35)',
                            color: '#059669',
                            fontWeight: 800,
                            fontSize: '0.84rem'
                          }}>
                            ✓ Attended (Default)
                          </div>
                        )}
                        <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '0.45rem' }}>
                          Status applied to all {selectedCandidateIds.length > 0 ? selectedCandidateIds.length : ''} selected candidate(s).
                        </div>
                      </div>
                    </div>

                    {/* Row 2: Notes / Remarks as TEXTAREA */}
                    <div>
                      <label className="form-label" style={{ fontWeight: 700, fontSize: '0.82rem', marginBottom: '0.35rem' }}>
                        Session Notes & Remarks
                      </label>
                      <textarea
                        className="input-control"
                        rows="3"
                        placeholder="Record detailed notes, candidate evaluation, interview feedback, or session participation remarks..."
                        value={addAttendeeNotes}
                        onChange={e => setAddAttendeeNotes(e.target.value)}
                        style={{
                          fontSize: '0.84rem',
                          lineHeight: 1.5,
                          resize: 'vertical',
                          minHeight: '75px',
                          padding: '0.55rem 0.75rem'
                        }}
                      />
                    </div>

                    {/* Row 3: Action Buttons */}
                    <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: '0.65rem', borderTop: '1px solid var(--border-light)', paddingTop: '0.75rem', marginTop: '0.25rem' }}>
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        onClick={() => setIsAddExistingOpen(false)}
                        style={{ padding: '0.45rem 0.95rem' }}
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        className="btn btn-primary btn-sm"
                        disabled={savingAttendee || selectedCandidateIds.length === 0}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.45rem',
                          fontWeight: 700,
                          padding: '0.45rem 1.15rem'
                        }}
                      >
                        <span>{savingAttendee ? '⏳' : '➕'}</span>
                        <span>
                          {savingAttendee 
                            ? 'Adding Candidates...' 
                            : (selectedCandidateIds.length > 1 
                                ? `Confirm Add (${selectedCandidateIds.length}) Candidates to Event` 
                                : (selectedCandidateIds.length === 1 
                                    ? 'Confirm Add (1) Candidate to Event' 
                                    : 'Select Candidates to Add'))}
                        </span>
                      </button>
                    </div>
                  </div>
                </form>
              )}

              {/* Attendees List Table */}
              {loadingAttendees ? (
                <div style={{ textAlign: 'center', padding: '2.5rem', color: 'var(--text-muted)' }}>
                  ⏳ Loading event attendees...
                </div>
              ) : attendeesList.length === 0 ? (
                <div style={{
                  padding: '3rem 1rem',
                  textAlign: 'center',
                  background: 'var(--bg-tertiary)',
                  borderRadius: 'var(--radius-md)',
                  border: '1px dashed var(--border-light)'
                }}>
                  <div style={{ fontSize: '2.5rem', marginBottom: '0.5rem' }}>📋</div>
                  <h4 style={{ margin: '0 0 0.35rem', fontWeight: 800 }}>No Attended Candidates Yet</h4>
                  <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', maxWidth: '400px', margin: '0 auto 1rem' }}>
                    Candidates who participate in this event will be listed here. You can register walk-ins immediately or link existing candidates.
                  </p>
                  <button className="btn btn-primary btn-sm" onClick={handleRegisterNewCandidateFromEvent}>
                    ➕ Register Walk-in Candidate
                  </button>
                </div>
              ) : (
                <div style={{
                  maxHeight: '380px',
                  overflowY: 'auto',
                  overflowX: 'auto',
                  border: '1px solid var(--border-light)',
                  borderRadius: 'var(--radius-md)'
                }}>
                  <table className="data-table" style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem' }}>
                    <thead style={{ position: 'sticky', top: 0, zIndex: 2, background: 'var(--bg-tertiary)' }}>
                      <tr style={{ textAlign: 'left', borderBottom: '1px solid var(--border-light)' }}>
                        <th style={{ padding: '0.65rem 0.75rem' }}>#</th>
                        <th style={{ padding: '0.65rem 0.75rem' }}>Candidate</th>
                        <th style={{ padding: '0.65rem 0.75rem' }}>CPR No.</th>
                        <th style={{ padding: '0.65rem 0.75rem' }}>Contact</th>
                        <th style={{ padding: '0.65rem 0.75rem' }}>Status in Pool</th>
                        <th style={{ padding: '0.65rem 0.75rem' }}>Attendance</th>
                        <th style={{ padding: '0.65rem 0.75rem' }}>Notes</th>
                        <th style={{ padding: '0.65rem 0.75rem', textAlign: 'center' }}>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {attendeesList.map((att, idx) => {
                        const rawSt = String(att.status || '').toLowerCase();
                        const displayStatus = isTraining
                          ? (['invited', 'attended', 'absent'].includes(rawSt) ? rawSt : 'invited')
                          : 'attended';
                        const attColor = 
                          displayStatus === 'attended' ? '#10b981' :
                          displayStatus === 'invited' ? '#7c3aed' :
                          displayStatus === 'absent' ? '#ef4444' : '#0284c7';

                        return (
                          <tr key={att.id} style={{ borderBottom: '1px solid var(--border-light)' }}>
                            <td style={{ padding: '0.65rem 0.75rem', color: 'var(--text-muted)' }}>{idx + 1}</td>
                            
                            <td style={{ padding: '0.65rem 0.75rem' }}>
                              <strong style={{ color: 'var(--text-primary)', display: 'block' }}>{att.full_name}</strong>
                              <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Ref: {att.ref_no}</span>
                            </td>

                            <td style={{ padding: '0.65rem 0.75rem', fontFamily: 'monospace', fontWeight: 700 }}>
                              {att.cpr_no || '—'}
                            </td>

                            <td style={{ padding: '0.65rem 0.75rem' }}>
                              <div>{att.phone || '—'}</div>
                              {att.email && <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>{att.email}</div>}
                            </td>

                            <td style={{ padding: '0.65rem 0.75rem' }}>
                              <div style={{ textTransform: 'capitalize', fontWeight: 600, fontSize: '0.78rem' }}>
                                {att.candidate_status || 'registered'}
                              </div>
                              <div style={{ marginTop: '3px' }}>
                                {(() => {
                                  const isJc = att.approved_by_job_center === true || String(att.approved_by_job_center || 'Yes').toLowerCase() === 'yes';
                                  const isTamkeen = att.approved_by_tamkeen === true || String(att.approved_by_tamkeen || '').toLowerCase() === 'yes';
                                  if (isJc && isTamkeen) {
                                    return (
                                      <span style={{
                                        fontSize: '0.66rem',
                                        fontWeight: 800,
                                        color: '#059669',
                                        background: 'rgba(16, 185, 129, 0.12)',
                                        border: '1px solid rgba(16, 185, 129, 0.35)',
                                        padding: '0.05rem 0.35rem',
                                        borderRadius: '3px',
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                        gap: '2px'
                                      }} title="Approved by both Job Center and Tamkeen">
                                        ✓ Both Approved
                                      </span>
                                    );
                                  }
                                  if (isJc) {
                                    return (
                                      <span style={{
                                        fontSize: '0.66rem',
                                        fontWeight: 800,
                                        color: '#d97706',
                                        background: 'rgba(245, 158, 11, 0.14)',
                                        border: '1px solid rgba(245, 158, 11, 0.35)',
                                        padding: '0.05rem 0.35rem',
                                        borderRadius: '3px',
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                        gap: '2px'
                                      }} title="Approved by Job Center only (Tamkeen Pending)">
                                        🏬 Job Center Only
                                      </span>
                                    );
                                  }
                                  return null;
                                })()}
                              </div>
                            </td>

                            <td style={{ padding: '0.65rem 0.75rem' }}>
                              {isTraining ? (
                                <select
                                  className="select-control"
                                  value={displayStatus}
                                  onChange={e => handleUpdateAttendeeStatus(att.candidate_id, e.target.value)}
                                  style={{
                                    padding: '0.2rem 0.45rem',
                                    fontSize: '0.75rem',
                                    fontWeight: 700,
                                    height: '28px',
                                    color: attColor,
                                    borderColor: `${attColor}60`
                                  }}
                                >
                                  <option value="invited">📩 Invited</option>
                                  <option value="attended">✓ Attended</option>
                                  <option value="absent">✕ Absent</option>
                                </select>
                              ) : (
                                <span
                                  className="badge badge-success"
                                  style={{
                                    fontSize: '0.74rem',
                                    fontWeight: 800,
                                    padding: '0.2rem 0.55rem',
                                    background: 'rgba(16, 185, 129, 0.14)',
                                    color: '#059669',
                                    border: '1px solid rgba(16, 185, 129, 0.35)'
                                  }}
                                >
                                  ✓ Attended
                                </span>
                              )}
                            </td>

                            <td style={{ padding: '0.65rem 0.75rem', color: 'var(--text-secondary)', fontSize: '0.75rem', maxWidth: '300px', wordBreak: 'break-word', whiteSpace: 'pre-wrap' }}>
                              {att.notes || '—'}
                            </td>

                            <td style={{ padding: '0.65rem 0.75rem', textAlign: 'center' }}>
                              <button
                                type="button"
                                style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--danger)', fontSize: '0.85rem' }}
                                onClick={() => handleRemoveAttendee(att.candidate_id, att.full_name)}
                                title="Remove attendee from event"
                              >
                                🗑️
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="modal-footer" style={{ borderTop: '1px solid var(--border-light)', paddingTop: '0.75rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
              <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', display: 'flex', gap: '0.85rem', flexWrap: 'wrap' }}>
                <span>Total Candidates: <strong>{attendeesList.length}</strong></span>
                {isTraining && (
                  <span>Invited: <strong style={{ color: '#7c3aed' }}>{attendeesList.filter(a => String(a.status || '').toLowerCase() === 'invited').length}</strong></span>
                )}
                <span>Attended: <strong style={{ color: '#10b981' }}>{attendeesList.filter(a => !isTraining || (a.status ? String(a.status).toLowerCase() : 'attended') === 'attended').length}</strong></span>
                {isTraining && (
                  <span>Absent: <strong style={{ color: '#ef4444' }}>{attendeesList.filter(a => String(a.status || '').toLowerCase() === 'absent').length}</strong></span>
                )}
              </div>
              <button className="btn btn-outline btn-sm" onClick={() => setIsAttendeesModalOpen(false)}>
                Close Studio
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// Subcomponent: Modal to Create or Edit an Event
function EventFormModal({ moduleType, moduleLabel, event, onClose, onSaved }) {
  const isEditing = Boolean(event);

  const [form, setForm] = useState({
    event_code: event?.event_code || '',
    module_type: event?.module_type || moduleType,
    title: event?.title || '',
    event_date: event?.event_date || new Date().toISOString().split('T')[0],
    event_time: event?.event_time || '09:00 AM - 01:00 PM',
    location: event?.location || (moduleType === 'training' ? 'Training Center - Hall 1' : 'Enma Mall Atrium'),
    status: event?.status || 'active',
    remarks: event?.remarks || ''
  });

  const [saving, setSaving] = useState(false);

  // Auto-generate preview code if creating new
  useEffect(() => {
    if (!isEditing && !form.event_code) {
      window.api.events.getNextCode(moduleType)
        .then(res => {
          if (res?.next_code) {
            setForm(prev => ({ ...prev, event_code: res.next_code }));
          }
        })
        .catch(() => {});
    }
  }, [isEditing, moduleType]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.title.trim() || !form.location.trim() || !form.event_date) {
      window.AppStore.showNotification('Title, Location and Date are mandatory', 'error');
      return;
    }

    setSaving(true);
    try {
      if (isEditing) {
        await window.api.events.update(event.id, form);
        window.AppStore.showNotification(`${moduleLabel} event updated successfully`, 'success');
      } else {
        await window.api.events.create(form);
        window.AppStore.showNotification(`${moduleLabel} event created successfully`, 'success');
      }
      onSaved();
    } catch (err) {
      window.AppStore.showNotification('Error saving event: ' + err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-overlay">
      <div className="modal-content" style={{ maxWidth: '620px' }}>
        <div className="modal-header">
          <h2 className="modal-title">
            {isEditing ? `✏️ Edit ${moduleLabel} Event` : `➕ Create New ${moduleLabel} Event`}
          </h2>
          <button className="modal-close-btn" onClick={onClose}>✕</button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <div className="form-row">
              <div className="form-group">
                <label className="form-label">Event Code</label>
                <input
                  type="text"
                  className="input-control"
                  value={form.event_code}
                  readOnly={!isEditing}
                  onChange={e => setForm({ ...form, event_code: e.target.value })}
                  style={{ fontFamily: 'monospace', fontWeight: 700 }}
                />
              </div>

              <div className="form-group">
                <label className="form-label">Status *</label>
                <select
                  className="select-control"
                  value={form.status}
                  onChange={e => setForm({ ...form, status: e.target.value })}
                  required
                >
                  <option value="active">Active (Ongoing / Scheduled)</option>
                  <option value="completed">Completed (Concluded)</option>
                </select>
              </div>
            </div>

            <div className="form-group">
              <label className="form-label">Event Title *</label>
              <input
                type="text"
                className="input-control"
                placeholder={moduleType === 'training' ? 'e.g. Workplace Ethics & Onboarding Workshop' : 'e.g. Annual Banking & Hospitality Job Fair 2026'}
                value={form.title}
                onChange={e => setForm({ ...form, title: e.target.value })}
                required
              />
            </div>

            <div className="form-row">
              <div className="form-group">
                <label className="form-label">Event Date *</label>
                <input
                  type="date"
                  className="input-control"
                  value={form.event_date}
                  onChange={e => setForm({ ...form, event_date: e.target.value })}
                  required
                />
              </div>

              <div className="form-group">
                <label className="form-label">Time / Schedule</label>
                <input
                  type="text"
                  className="input-control"
                  placeholder="e.g. 09:00 AM - 01:00 PM"
                  value={form.event_time}
                  onChange={e => setForm({ ...form, event_time: e.target.value })}
                />
              </div>
            </div>

            <div className="form-group">
              <label className="form-label">Location / Venue *</label>
              <input
                type="text"
                className="input-control"
                placeholder="e.g. Enma Mall Atrium, Riffa / Bahrain Polytechnic Hall 2"
                value={form.location}
                onChange={e => setForm({ ...form, location: e.target.value })}
                required
              />
            </div>

            <div className="form-group">
              <label className="form-label">Remarks / Description</label>
              <textarea
                className="input-control"
                rows="3"
                placeholder="Session objectives, candidate instructions, or corporate sponsors..."
                value={form.remarks}
                onChange={e => setForm({ ...form, remarks: e.target.value })}
              />
            </div>
          </div>

          <div className="modal-footer" style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.65rem' }}>
            <button type="button" className="btn btn-outline" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? 'Saving...' : (isEditing ? 'Save Changes' : 'Create Event')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

window.EventsView = EventsView;

