/**
 * Interviews View - Standalone Interview Scheduling & Candidate Evaluation
 * Powered by DataTable with status tabs, employer/job filters, expandable candidate roster, and evaluation modal.
 */

function InterviewsView({ state }) {
  const { useState, useMemo } = React;
  const { interviews = [], jobs = [] } = state || {};

  const [statusFilter, setStatusFilter] = useState('all');
  const [selectedEmployer, setSelectedEmployer] = useState('');
  const [selectedJobId, setSelectedJobId] = useState('');

  const jobMap = useMemo(() => {
    const map = {};
    (jobs || []).forEach(j => { map[Number(j.id)] = j; });
    return map;
  }, [jobs]);

  const enrichedInterviews = useMemo(() => {
    return (interviews || []).map(inv => {
      const job = jobMap[Number(inv.job_id)] || {};
      return {
        ...inv,
        company_name: inv.company_name || job.company_name || 'Employer',
        job_title: inv.job_title || job.position_title || 'Position',
        job_code: inv.job_code || job.job_code || ''
      };
    });
  }, [interviews, jobMap]);

  const employersList = useMemo(() => {
    const set = new Set();
    enrichedInterviews.forEach(inv => {
      if (inv.company_name) set.add(inv.company_name);
    });
    return Array.from(set).sort();
  }, [enrichedInterviews]);

  const statusCounts = useMemo(() => {
    const counts = { all: enrichedInterviews.length, scheduled: 0, in_progress: 0, completed: 0, cancelled: 0 };
    enrichedInterviews.forEach(inv => {
      const st = String(inv.status || 'scheduled').toLowerCase();
      if (counts[st] !== undefined) counts[st]++;
    });
    return counts;
  }, [enrichedInterviews]);

  const displayData = useMemo(() => {
    return enrichedInterviews.filter(inv => {
      const st = String(inv.status || 'scheduled').toLowerCase();
      if (statusFilter !== 'all' && st !== statusFilter) return false;
      if (selectedEmployer && inv.company_name !== selectedEmployer) return false;
      if (selectedJobId && String(inv.job_id) !== String(selectedJobId)) return false;
      return true;
    });
  }, [enrichedInterviews, statusFilter, selectedEmployer, selectedJobId]);

  const getStatusBadge = (status) => {
    const st = String(status || 'scheduled').toLowerCase();
    if (st === 'completed') return { label: '✓ Completed', cls: 'badge-success' };
    if (st === 'in_progress') return { label: '⚡ In Progress', cls: 'badge-info' };
    if (st === 'cancelled') return { label: '✕ Cancelled', cls: 'badge-danger' };
    return { label: '📅 Scheduled', cls: 'badge-warning' };
  };

  const getCandidateOutcomeBadge = (st) => {
    const s = String(st || 'scheduled').toLowerCase();
    if (s === 'passed' || s === 'selected') return { label: '⭐ Passed', color: '#059669', bg: 'rgba(16,185,129,0.14)' };
    if (s === 'attended') return { label: '✓ Attended', color: '#0284c7', bg: 'rgba(2,132,199,0.14)' };
    if (s === 'rejected') return { label: '✕ Rejected', color: '#dc2626', bg: 'rgba(239,68,68,0.14)' };
    if (s === 'absent') return { label: '⚠️ Absent', color: '#d97706', bg: 'rgba(245,158,11,0.14)' };
    return { label: '📅 Scheduled', color: '#475569', bg: 'var(--bg-tertiary)' };
  };

  const renderChildRow = (row) => {
    const roster = Array.isArray(row.candidates) ? row.candidates : [];
    return (
      <div style={{ padding: '0.85rem 1.1rem', background: 'var(--bg-secondary)', borderTop: '1px solid var(--border-light)' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.6rem', flexWrap: 'wrap', gap: '0.5rem' }}>
          <strong style={{ fontSize: '0.82rem', color: 'var(--primary)' }}>
            👥 Candidate Roster ({roster.length})
          </strong>
          {row.remarks && (
            <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
              <strong>Session Notes:</strong> {row.remarks}
            </span>
          )}
        </div>
        {roster.length > 0 ? (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '0.5rem' }}>
            {roster.map((c, idx) => {
              const badge = getCandidateOutcomeBadge(c.status);
              return (
                <div
                  key={c.candidate_id || c.id || idx}
                  style={{
                    background: 'var(--bg-card)',
                    border: '1px solid var(--border-light)',
                    borderRadius: '6px',
                    padding: '0.5rem 0.7rem',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '0.5rem'
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 700, fontSize: '0.82rem', color: 'var(--text-primary)' }}>{c.full_name || 'Candidate'}</div>
                    <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                      {c.ref_no || ''} {c.cpr_no ? `• CPR: ${c.cpr_no}` : ''}
                    </div>
                  </div>
                  <span style={{ fontSize: '0.7rem', fontWeight: 700, padding: '0.15rem 0.45rem', borderRadius: '4px', background: badge.bg, color: badge.color, whiteSpace: 'nowrap' }}>
                    {badge.label}
                  </span>
                </div>
              );
            })}
          </div>
        ) : (
          <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>No candidates attached to this interview session yet.</div>
        )}
      </div>
    );
  };

  const columns = [
    {
      key: 'interview_code',
      label: 'Interview Session',
      sortable: true,
      render: (val, row) => (
        <div>
          <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 800, color: 'var(--primary)', fontSize: '0.85rem' }}>
            {val || `INT-${row.id}`}
          </span>
          <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginTop: '2px' }}>
            📅 {window.formatAppDate ? window.formatAppDate(row.interview_date) : row.interview_date}
            {row.interview_time ? ` • ⏰ ${row.interview_time}` : ''}
          </div>
          {row.location && (
            <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>📍 {row.location}</div>
          )}
        </div>
      )
    },
    {
      key: 'job_title',
      label: 'Job Opening & Employer',
      sortable: true,
      render: (val, row) => (
        <div>
          <strong style={{ fontSize: '0.86rem', color: 'var(--text-primary)' }}>{val}</strong>
          {row.job_code && (
            <span style={{ marginLeft: '0.4rem', fontSize: '0.72rem', fontFamily: 'var(--font-mono)', color: 'var(--text-muted)' }}>
              ({row.job_code})
            </span>
          )}
          <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)', marginTop: '2px' }}>
            🏢 {row.company_name}
          </div>
        </div>
      )
    },
    {
      key: 'candidates_count',
      label: 'Candidates & Outcomes',
      sortable: false,
      render: (_, row) => {
        const roster = Array.isArray(row.candidates) ? row.candidates : [];
        const total = row.candidates_count || roster.length;
        const passed = roster.filter(c => ['passed', 'selected'].includes(String(c.status || '').toLowerCase())).length;
        const attended = roster.filter(c => String(c.status || '').toLowerCase() === 'attended').length;
        return (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '3px', alignItems: 'flex-start' }}>
            <span className="badge badge-info" style={{ fontSize: '0.74rem', fontWeight: 700 }}>
              👥 {total} Candidate(s)
            </span>
            {(passed > 0 || attended > 0) && (
              <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', display: 'flex', gap: '0.45rem' }}>
                {passed > 0 && <span style={{ color: '#059669', fontWeight: 700 }}>⭐ {passed} Passed</span>}
                {attended > 0 && <span style={{ color: '#0284c7', fontWeight: 700 }}>✓ {attended} Attended</span>}
              </div>
            )}
          </div>
        );
      }
    },
    {
      key: 'status',
      label: 'Status',
      sortable: true,
      render: (val) => {
        const b = getStatusBadge(val);
        return <span className={`badge ${b.cls}`} style={{ fontSize: '0.74rem', fontWeight: 700 }}>{b.label}</span>;
      }
    },
    {
      key: 'actions',
      label: 'Actions',
      sortable: false,
      render: (_, row) => (
        <button
          type="button"
          className="btn btn-outline btn-sm"
          style={{ fontSize: '0.74rem', padding: '0.28rem 0.65rem', borderColor: '#0284c7', color: '#0284c7', fontWeight: 700, whiteSpace: 'nowrap' }}
          onClick={() => window.AppStore.openModal('JOB_INTERVIEWS', { jobId: row.job_id, interviewId: row.id })}
        >
          🤝 View / Evaluate
        </button>
      )
    }
  ];

  return (
    <div>
      <div className="page-header" style={{ marginBottom: '0.85rem' }}>
        <div className="page-title-group">
          <h1>🤝 Interviews & Candidate Evaluation</h1>
          <p className="page-subtitle">
            Schedule employer interviews, track candidate attendance, record evaluations, and initiate placements
          </p>
        </div>
        <div className="header-actions">
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => window.AppStore.openModal('SCHEDULE_INTERVIEW')}
          >
            🤝 Schedule Interview
          </button>
        </div>
      </div>

      {/* Status Filter Tabs */}
      <div style={{ display: 'flex', gap: '0.45rem', marginBottom: '0.75rem', overflowX: 'auto' }}>
        {[
          { key: 'all', label: '📋 All Interviews', count: statusCounts.all },
          { key: 'scheduled', label: '📅 Scheduled', count: statusCounts.scheduled },
          { key: 'in_progress', label: '⚡ In Progress', count: statusCounts.in_progress },
          { key: 'completed', label: '✓ Completed', count: statusCounts.completed }
        ].map(tab => (
          <button
            key={tab.key}
            type="button"
            className={`btn btn-sm ${statusFilter === tab.key ? 'btn-primary' : 'btn-outline'}`}
            style={{ borderRadius: 'var(--radius-full)', padding: '0.3rem 0.8rem', fontSize: '0.8rem', whiteSpace: 'nowrap' }}
            onClick={() => setStatusFilter(tab.key)}
          >
            <span>{tab.label}</span>
            <span style={{
              marginLeft: '0.4rem',
              background: statusFilter === tab.key ? 'rgba(255,255,255,0.25)' : 'var(--bg-tertiary)',
              padding: '0.08rem 0.42rem',
              borderRadius: 'var(--radius-full)',
              fontSize: '0.72rem',
              fontWeight: 800
            }}>
              {tab.count}
            </span>
          </button>
        ))}
      </div>

      {/* Filter Card */}
      <div className="card" style={{ padding: '0.7rem 1rem', marginBottom: '0.85rem', display: 'flex', alignItems: 'center', gap: '0.85rem', flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
          <span style={{ fontSize: '0.8rem', fontWeight: 700 }}>🏢 Employer:</span>
          <select
            className="select-control"
            style={{ padding: '0.3rem 0.65rem', fontSize: '0.8rem', minWidth: '170px', width: 'auto' }}
            value={selectedEmployer}
            onChange={e => setSelectedEmployer(e.target.value)}
          >
            <option value="">All Employers</option>
            {employersList.map(emp => (
              <option key={emp} value={emp}>{emp}</option>
            ))}
          </select>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
          <span style={{ fontSize: '0.8rem', fontWeight: 700 }}>💼 Job Opening:</span>
          <select
            className="select-control"
            style={{ padding: '0.3rem 0.65rem', fontSize: '0.8rem', minWidth: '200px', width: 'auto' }}
            value={selectedJobId}
            onChange={e => setSelectedJobId(e.target.value)}
          >
            <option value="">All Job Openings</option>
            {(jobs || []).map(j => (
              <option key={j.id} value={j.id}>{j.position_title} — {j.company_name}</option>
            ))}
          </select>
        </div>

        {(selectedEmployer || selectedJobId || statusFilter !== 'all') && (
          <button
            type="button"
            className="btn btn-outline btn-sm"
            style={{ fontSize: '0.74rem', borderColor: 'var(--danger)', color: 'var(--danger)' }}
            onClick={() => { setSelectedEmployer(''); setSelectedJobId(''); setStatusFilter('all'); }}
          >
            ✕ Clear Filters
          </button>
        )}
      </div>

      <div className="card">
        <window.DataTable
          columns={columns}
          data={displayData}
          expandable={true}
          renderChildRow={renderChildRow}
          searchPlaceholder="🔍 Search Interview Code, Job Title, Employer, Location, or Candidate..."
          exportFilename="Interviews_Registry.csv"
          emptyMessage="No interview sessions found."
        />
      </div>
    </div>
  );
}

window.InterviewsView = InterviewsView;
