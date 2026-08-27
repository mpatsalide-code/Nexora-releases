export default function AppShell({ sidebar, toast = null, children, className = '' }) {
  return (
    <main className={`dashboard-app nexora-app-shell ${className}`.trim()}>
      {toast}
      {sidebar}
      <section className="dashboard-page nexora-app-shell__page">
        <section className="content-shell dashboard-content-shell nexora-app-shell__content">
          {children}
        </section>
      </section>
    </main>
  );
}
