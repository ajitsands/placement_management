/**
 * Two-Tier Header Navigation System:
 * 1. Thin Top Header: Propel logo, portal title, ACT AS role switcher, theme toggle, settings icon, profile icon, and Sign Out.
 * 2. Dedicated Horizontal Menu Bar: Full-width navigation links directly underneath the top header.
 */

const { useState, useEffect, useRef } = React;

function NavIcon({ type }) {
  const props = {
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: '2',
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    className: 'menu-svg-icon'
  };

  switch (type) {
    case 'dashboard':
      return (
        <svg {...props}>
          <rect x="3" y="3" width="7" height="9" rx="1" />
          <rect x="14" y="3" width="7" height="5" rx="1" />
          <rect x="14" y="12" width="7" height="9" rx="1" />
          <rect x="3" y="16" width="7" height="5" rx="1" />
        </svg>
      );
    case 'candidates':
      return (
        <svg {...props}>
          <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
          <circle cx="9" cy="7" r="4" />
          <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
          <path d="M16 3.13a4 4 0 0 1 0 7.75" />
        </svg>
      );
    case 'jobs':
      return (
        <svg {...props}>
          <rect x="2" y="7" width="20" height="14" rx="2" ry="2" />
          <path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16" />
        </svg>
      );
    case 'interviews':
      return (
        <svg {...props}>
          <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
        </svg>
      );
    case 'events_menu':
      return (
        <svg {...props}>
          <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
          <line x1="16" y1="2" x2="16" y2="6" />
          <line x1="8" y1="2" x2="8" y2="6" />
          <line x1="3" y1="10" x2="21" y2="10" />
        </svg>
      );
    case 'training':
      return (
        <svg {...props}>
          <path d="M22 10v6M2 10l10-5 10 5-10 5z" />
          <path d="M6 12v5c3 3 9 3 12 0v-5" />
        </svg>
      );
    case 'career_fair':
      return (
        <svg {...props}>
          <path d="M3 21h18" />
          <path d="M19 21v-4" />
          <path d="M5 21v-4" />
          <path d="M4 11V7a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v4" />
          <path d="M2 11h20v6H2z" />
          <circle cx="12" cy="7" r="1.5" />
        </svg>
      );
    case 'placements':
      return (
        <svg {...props}>
          <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
          <circle cx="9" cy="7" r="4" />
          <polyline points="16 11 18 13 22 9" />
        </svg>
      );
    case 'milestones':
      return (
        <svg {...props}>
          <circle cx="12" cy="13" r="8" />
          <path d="M12 9v4l2.5 2.5" />
          <path d="M5 3L2 6" />
          <path d="M22 6l-3-3" />
          <path d="M12 2v3" />
        </svg>
      );
    case 'claims':
      return (
        <svg {...props}>
          <rect x="2" y="7" width="20" height="14" rx="2" ry="2" />
          <path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16" />
        </svg>
      );
    case 'disputes':
      return (
        <svg {...props}>
          <path d="m16 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z" />
          <path d="m2 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z" />
          <path d="M7 21h10" />
          <path d="M12 3v18" />
          <path d="M3 7h2c2 0 5-1 7-2 2 1 5 2 7 2h2" />
        </svg>
      );
    case 'payments':
      return (
        <svg {...props}>
          <rect x="2" y="5" width="20" height="14" rx="2" />
          <line x1="2" y1="10" x2="22" y2="10" />
        </svg>
      );
    case 'invoices':
      return (
        <svg {...props}>
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
          <polyline points="14 2 14 8 20 8" />
          <line x1="16" y1="13" x2="8" y2="13" />
          <line x1="16" y1="17" x2="8" y2="17" />
        </svg>
      );
    case 'reports':
      return (
        <svg {...props}>
          <line x1="18" y1="20" x2="18" y2="10" />
          <line x1="12" y1="20" x2="12" y2="4" />
          <line x1="6" y1="20" x2="6" y2="14" />
        </svg>
      );
    case 'users':
      return (
        <svg {...props}>
          <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
          <circle cx="12" cy="10" r="3" />
        </svg>
      );
    case 'profile':
      return (
        <svg {...props}>
          <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
          <circle cx="12" cy="7" r="4" />
        </svg>
      );
    case 'settings':
      return (
        <svg {...props}>
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
        </svg>
      );
    default:
      return null;
  }
}

function getUserRoleLabel(role) {
  switch ((role || '').toLowerCase()) {
    case 'superadmin':
      return 'Super Admin';
    case 'admin':
      return 'Administrator';
    case 'case_manager':
      return 'Case Manager';
    case 'finance':
      return 'Finance Officer';
    case 'auditor':
      return 'Auditor';
    default:
      return role ? role.replace(/_/g, ' ') : 'User';
  }
}

function getRoleBadgeStyle(role) {
  switch ((role || '').toLowerCase()) {
    case 'superadmin':
      return { background: 'rgba(124, 58, 237, 0.12)', color: '#7c3aed' };
    case 'admin':
      return { background: 'rgba(37, 99, 235, 0.12)', color: '#2563eb' };
    case 'case_manager':
      return { background: 'rgba(5, 150, 105, 0.12)', color: '#059669' };
    case 'finance':
      return { background: 'rgba(217, 119, 6, 0.12)', color: '#d97706' };
    default:
      return { background: 'rgba(100, 116, 139, 0.12)', color: '#64748b' };
  }
}

function getUserInitials(name) {
  if (!name) return 'U';
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].substring(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function Navbar({ state }) {
  const { useState, useEffect, useRef } = React;
  const [mobileOpen, setMobileOpen] = useState(false);
  const [openDropdownId, setOpenDropdownId] = useState(null);
  const [dropdownPos, setDropdownPos] = useState({ top: 96, left: 0 });
  const dropdownRefs = useRef({});
  const { currentUser = {}, activeTab, theme, settings = {}, databaseStatus, language = 'en', events = [] } = state;
  const isAdminOrSuper = currentUser.role === 'superadmin' || currentUser.role === 'admin';

  useEffect(() => {
    const handleOutsideClick = (e) => {
      const refs = Object.values(dropdownRefs.current || {});
      const clickedInside = refs.some(el => el && el.contains(e.target));
      if (!clickedInside) {
        setOpenDropdownId(null);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  // Dedicated horizontal menu items: Dashboard -> Candidates -> Events -> Jobs -> Interviews -> ...
  const navItems = [
    { id: 'dashboard', label: 'Dashboard' },
    { id: 'candidates', label: 'Candidates' },
    {
      id: 'events_menu',
      label: 'Events',
      subItems: [
        { id: 'training', label: '🎓 Training Module', desc: 'Training Invitations & Attendance' },
        { id: 'career_fair', label: '🎪 Career Fair Module', desc: 'Career Fair Attendance & Walk-Ins' }
      ]
    },
    { id: 'jobs', label: 'Jobs' },
    { id: 'interviews', label: 'Interviews' },
    { id: 'placements', label: 'Placements' },
    { id: 'milestones', label: 'Retention Milestones' },
    { id: 'claims', label: 'Claims Ledger' },
    { id: 'disputes', label: 'Dispute Management' },
    { id: 'invoices', label: 'Invoices' },
    { id: 'payments', label: 'Collection Ledger' },
    {
      id: 'reports',
      label: 'Reports',
      subItems: [
        { id: 'monthly_reports', label: '📅 Monthly Claims', desc: 'Outstanding Due & Monthly Claims' },
        { id: 'reports', label: '📊 Other Reports', desc: 'Audit Logs, Collections & KPIs' }
      ]
    }
  ];

  const handleNavClick = (tabId) => {
    window.AppStore.setActiveTab(tabId);
    setMobileOpen(false);
    setOpenDropdownId(null);
  };

  const handleLogout = async () => {
    const swal = window.Swal || window.swal;
    if (swal) {
      const res = await swal.fire({
        title: 'Sign Out?',
        text: 'Are you sure you want to sign out from the portal?',
        icon: 'question',
        showCancelButton: true,
        confirmButtonColor: '#2563eb',
        cancelButtonColor: '#64748b',
        confirmButtonText: 'Yes, Sign Out',
        cancelButtonText: 'Stay Logged In',
        reverseButtons: true
      });
      if (res.isConfirmed) {
        await window.AppStore.logout();
      }
    } else if (confirm('Are you sure you want to sign out from the portal?')) {
      await window.AppStore.logout();
    }
  };

  return (
    <header className="portal-header-wrapper">
      {/* 1. THIN TOP HEADER */}
      <div className="top-header">
        <div className="top-header-container">
          {/* Left: Logo & Portal Branding */}
          <div className="top-header-left" onClick={() => handleNavClick('dashboard')} style={{ cursor: 'pointer' }}>
            <img
              src="logo/propel_logo.jpeg"
              alt="Propel SaNDS Lab Logo"
              className="top-header-logo-img"
              onError={(e) => {
                e.target.style.display = 'none';
                document.getElementById('top-fallback-logo').style.display = 'flex';
              }}
            />
            <div id="top-fallback-logo" className="top-header-logo-fallback" style={{ display: 'none' }}>
              PROPEL
            </div>

            <div className="top-header-title-group">
              <span className="top-header-app-name">
                {settings.app_name || 'Candidate Placement & Claims Management Portal'}
              </span>
            </div>

            <span className="top-header-country-badge" title="Kingdom of Bahrain - National Portal">
              <svg width="16" height="11" viewBox="0 0 16 11" fill="none" style={{ borderRadius: '2px', display: 'inline-block', verticalAlign: 'middle', boxShadow: '0 0 1px rgba(0,0,0,0.3)' }} aria-hidden="true">
                <rect width="16" height="11" fill="#ce1126" />
                <polygon points="0,0 4.8,0 6.4,1.1 4.8,2.2 6.4,3.3 4.8,4.4 6.4,5.5 4.8,6.6 6.4,7.7 4.8,8.8 6.4,9.9 4.8,11 0,11" fill="#ffffff" />
              </svg>
              <span>{settings.default_country || 'BAHRAIN'}</span>
            </span>
          </div>

          {/* Right: Language Switcher, Theme Toggle, Settings, User Capsule, Sign Out */}
          <div className="top-header-right">

            {/* Language Switcher Link (English | العربية) */}
            <button
              type="button"
              className="top-lang-btn"
              onClick={() => window.AppStore.toggleLanguage()}
              title={language === 'en' ? 'التحويل إلى العربية (Switch to Arabic)' : 'Switch to English'}
              aria-label="Switch Language"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ width: '14px', height: '14px' }}>
                <circle cx="12" cy="12" r="10" />
                <line x1="2" y1="12" x2="22" y2="12" />
                <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
              </svg>
              <span className="top-lang-text">
                {language === 'en' ? 'العربية' : 'English'}
              </span>
            </button>

            {/* Dark/Light Mode Toggle */}
            <button
              type="button"
              className="top-theme-btn"
              onClick={() => window.AppStore.toggleTheme()}
              title={`Switch to ${theme === 'light' ? 'Dark Mode' : 'Light Mode'}`}
              aria-label="Toggle Theme"
            >
              {theme === 'light' ? (
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ width: '16px', height: '16px' }}>
                  <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
                </svg>
              ) : (
                <svg viewBox="0 0 24 24" fill="none" stroke="#facc15" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ width: '16px', height: '16px' }}>
                  <circle cx="12" cy="12" r="5" />
                  <line x1="12" y1="1" x2="12" y2="3" />
                  <line x1="12" y1="21" x2="12" y2="23" />
                  <line x1="4.22" y1="4.22" x2="5.64" y2="5.64" />
                  <line x1="18.36" y1="18.36" x2="19.78" y2="19.78" />
                  <line x1="1" y1="12" x2="3" y2="12" />
                  <line x1="21" y1="12" x2="23" y2="12" />
                  <line x1="4.22" y1="19.78" x2="5.64" y2="18.36" />
                  <line x1="18.36" y1="5.64" x2="19.78" y2="4.22" />
                </svg>
              )}
            </button>

            {/* Users Management (Top Navigation Icon for Admin/Superadmin) */}
            {isAdminOrSuper && (
              <button
                type="button"
                className={`top-icon-btn ${activeTab === 'users' ? 'active' : ''}`}
                onClick={() => handleNavClick('users')}
                title="User Management"
                aria-label="Users"
              >
                <NavIcon type="users" />
              </button>
            )}

            {/* Settings (Icon Only with Tooltip, No Text) */}
            <button
              type="button"
              className={`top-icon-btn ${activeTab === 'settings' ? 'active' : ''}`}
              onClick={() => handleNavClick('settings')}
              title="System Settings"
              aria-label="Settings"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ width: '16px', height: '16px' }}>
                <circle cx="12" cy="12" r="3" />
                <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
              </svg>
            </button>

            {/* Logged in User Capsule with Name and User Type */}
            <div
              className={`top-user-capsule ${activeTab === 'profile' ? 'active' : ''}`}
              onClick={() => handleNavClick('profile')}
              title={`Logged in as ${currentUser.full_name || currentUser.username || 'User'} (${getUserRoleLabel(currentUser.role)}) — Click to view Profile`}
              role="button"
              tabIndex={0}
            >
              <div className="top-user-avatar">
                {getUserInitials(currentUser.full_name || currentUser.username)}
              </div>
              <div className="top-user-details">
                <span className="top-user-name">
                  {currentUser.full_name || currentUser.username || 'User'}
                </span>
                <span className="top-user-role-badge" style={getRoleBadgeStyle(currentUser.role)}>
                  {getUserRoleLabel(currentUser.role)}
                </span>
              </div>
            </div>

            {/* Sign Out Button */}
            <button
              type="button"
              className="top-logout-btn"
              onClick={handleLogout}
              title="Sign Out of Portal"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ width: '14px', height: '14px' }}>
                <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                <polyline points="16 17 21 12 16 7" />
                <line x1="21" y1="12" x2="9" y2="12" />
              </svg>
              <span className="hide-mobile">Sign Out</span>
            </button>

            {/* Mobile Menu Toggle Button */}
            <button
              type="button"
              className="top-mobile-toggle-btn"
              onClick={() => setMobileOpen(!mobileOpen)}
              title="Toggle Navigation Menu"
              aria-label="Toggle Menu"
            >
              {mobileOpen ? (
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ width: '18px', height: '18px' }}>
                  <line x1="18" y1="6" x2="6" y2="18" />
                  <line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              ) : (
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ width: '18px', height: '18px' }}>
                  <line x1="3" y1="12" x2="21" y2="12" />
                  <line x1="3" y1="6" x2="21" y2="6" />
                  <line x1="3" y1="18" x2="21" y2="18" />
                </svg>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* 2. DEDICATED HORIZONTAL MENU BAR */}
      <nav className={`horizontal-menu-bar ${mobileOpen ? 'mobile-open' : ''}`}>
        <div className="horizontal-menu-container">
          <ul className="horizontal-menu-list">
            {navItems.map((item) => {
              const hasSub = Array.isArray(item.subItems) && item.subItems.length > 0;
              const isActive = hasSub
                ? item.subItems.some(sub => sub.id === activeTab)
                : activeTab === item.id;

              if (hasSub) {
                const isOpen = openDropdownId === item.id;
                return (
                  <li
                    key={item.id}
                    ref={(el) => { dropdownRefs.current[item.id] = el; }}
                    className={`horizontal-menu-item ${isActive ? 'active' : ''}`}
                    style={{ position: 'relative' }}
                    onClick={() => {
                      const refEl = dropdownRefs.current[item.id];
                      if (!isOpen && refEl) {
                        const rect = refEl.getBoundingClientRect();
                        const left = Math.min(rect.left, Math.max(8, window.innerWidth - 260));
                        setDropdownPos({ top: rect.bottom + 6, left });
                      }
                      setOpenDropdownId(prev => (prev === item.id ? null : item.id));
                    }}
                  >
                    <span className="menu-icon">
                      <NavIcon type={item.id} />
                    </span>
                    <span className="menu-label">{item.label}</span>
                    <span style={{ fontSize: '0.65rem', marginLeft: '0.2rem', opacity: 0.8 }}>▾</span>

                    {isOpen && (
                      <div
                        style={{
                          position: 'fixed',
                          top: `${dropdownPos.top}px`,
                          left: `${dropdownPos.left}px`,
                          minWidth: '245px',
                          background: 'var(--bg-card, #ffffff)',
                          border: '1px solid var(--border-light, #e2e8f0)',
                          borderRadius: '10px',
                          boxShadow: '0 10px 25px rgba(15, 23, 42, 0.18)',
                          padding: '0.4rem',
                          zIndex: 9999,
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '0.25rem'
                        }}
                        onClick={(e) => e.stopPropagation()}
                      >
                        {item.subItems.map(sub => {
                          const subActive = activeTab === sub.id;
                          return (
                            <button
                              key={sub.id}
                              type="button"
                              onClick={() => handleNavClick(sub.id)}
                              style={{
                                textAlign: 'left',
                                width: '100%',
                                border: 'none',
                                background: subActive ? 'rgba(37, 99, 235, 0.1)' : 'transparent',
                                color: subActive ? 'var(--primary, #2563eb)' : 'var(--text-primary, #0f172a)',
                                borderRadius: '7px',
                                padding: '0.55rem 0.75rem',
                                cursor: 'pointer',
                                display: 'flex',
                                flexDirection: 'column',
                                gap: '2px'
                              }}
                            >
                              <span style={{ fontWeight: 700, fontSize: '0.84rem' }}>{sub.label}</span>
                              <span style={{ fontSize: '0.72rem', color: 'var(--text-muted, #64748b)' }}>{sub.desc}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </li>
                );
              }

              return (
                <li
                  key={item.id}
                  className={`horizontal-menu-item ${isActive ? 'active' : ''}`}
                  onClick={() => handleNavClick(item.id)}
                >
                  <span className="menu-icon">
                    <NavIcon type={item.id} />
                  </span>
                  <span className="menu-label">{item.label}</span>
                </li>
              );
            })}
          </ul>
        </div>
      </nav>
    </header>
  );
}

window.Navbar = Navbar;
