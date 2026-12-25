import { useState } from 'react';
import { AlertCircle, RefreshCw } from 'lucide-react';
import { AppProvider, useApp } from './context/AppContext';
import { LoginPage } from './components/layout/LoginPage';
import { ChangePasswordPage } from './components/layout/ChangePasswordPage';
import { ShellBar } from './components/layout/ShellBar';
import { Sidebar } from './components/layout/Sidebar';
import { ToastContainer } from './components/ui/Toast';
import { HomePage } from './pages/HomePage';
import { MM01MaterialsPage } from './pages/mm/MM01MaterialsPage';
import { MIGOMovementsPage } from './pages/mm/MIGOMovementsPage';
import { MB51MaterialDocsPage } from './pages/mm/MB51MaterialDocsPage';
import { MMBEStockOverviewPage } from './pages/mm/MMBEStockOverviewPage';
import { ME21NPurchaseOrdersPage } from './pages/mm/ME21NPurchaseOrdersPage';
import { XK01VendorsPage } from './pages/mm/XK01VendorsPage';
import { MIROVendorInvoicesPage } from './pages/mm/MIROVendorInvoicesPage';
import { XD01CustomersPage } from './pages/sd/XD01CustomersPage';
import { VA01SalesOrdersPage } from './pages/sd/VA01SalesOrdersPage';
import { VF01InvoicesPage } from './pages/sd/VF01InvoicesPage';
import { FB50FinancePage } from './pages/fi/FB50FinancePage';
import { FB03DocumentsPage } from './pages/fi/FB03DocumentsPage';
import { F01TrialBalancePage } from './pages/fi/F01TrialBalancePage';
import { F28PaymentsPage } from './pages/fi/F28PaymentsPage';
import { F53VendorPaymentsPage } from './pages/fi/F53VendorPaymentsPage';
import { PA30HRPage } from './pages/hr/PA30HRPage';
import { CS01BomsPage } from './pages/pp/CS01BomsPage';
import { CO01WorkOrdersPage } from './pages/pp/CO01WorkOrdersPage';
import { SU01AdminPage } from './pages/admin/SU01AdminPage';
import { L } from './i18n';

function Workspace() {
  const { configError, loadingConfig, reloadConfig, user, loadingAuth, activeTCode, lang } =
    useApp();
  const [sidebarOpen, setSidebarOpen] = useState(true);

  if (loadingConfig || loadingAuth) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[var(--sap-bg)] gap-3">
        <div
          className="w-9 h-9 rounded-full border-3 border-t-transparent animate-spin"
          style={{ borderColor: 'var(--sap-brand-text)', borderTopColor: 'transparent' }}
        />
        <p className="text-sm font-medium text-[var(--sap-text-muted)]">
          {L(lang, 'SAP Fiori Horizon yükleniyor...', 'Loading SAP Fiori Horizon...')}
        </p>
      </div>
    );
  }

  if (configError) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4 bg-[var(--sap-bg)]">
        <div className="fiori-card max-w-md w-full p-6 text-center space-y-3">
          <AlertCircle className="w-10 h-10 text-[var(--sap-negative)] mx-auto" />
          <h2 className="text-lg font-bold">
            {L(lang, 'Sunucu Yapılandırması Alınamadı', 'Failed to Load Server Config')}
          </h2>
          <p className="text-sm text-[var(--sap-text-muted)]">{configError}</p>
          <button
            type="button"
            onClick={() => void reloadConfig()}
            className="fiori-btn-primary inline-flex items-center gap-2 px-4 py-2 text-sm cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" />
            {L(lang, 'Tekrar Dene', 'Retry')}
          </button>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <>
        <LoginPage />
        <ToastContainer />
      </>
    );
  }

  if (user.must_change_password) {
    return (
      <>
        <ChangePasswordPage />
        <ToastContainer />
      </>
    );
  }

  const renderPage = () => {
    switch (activeTCode) {
      case 'MM01':
        return <MM01MaterialsPage />;
      case 'MIGO':
        return <MIGOMovementsPage />;
      case 'MB51':
        return <MB51MaterialDocsPage />;
      case 'MMBE':
        return <MMBEStockOverviewPage />;
      case 'ME21N':
        return <ME21NPurchaseOrdersPage />;
      case 'XK01':
        return <XK01VendorsPage />;
      case 'MIRO':
        return <MIROVendorInvoicesPage />;
      case 'XD01':
        return <XD01CustomersPage />;
      case 'VA01':
        return <VA01SalesOrdersPage />;
      case 'VF01':
        return <VF01InvoicesPage />;
      case 'FB50':
        return <FB50FinancePage />;
      case 'FB03':
        return <FB03DocumentsPage />;
      case 'F.01':
        return <F01TrialBalancePage />;
      case 'F-28':
        return <F28PaymentsPage />;
      case 'F-53':
        return <F53VendorPaymentsPage />;
      case 'PA30':
        return <PA30HRPage />;
      case 'CS01':
        return <CS01BomsPage />;
      case 'CO01':
        return <CO01WorkOrdersPage />;
      case 'SU01':
        return <SU01AdminPage />;
      default:
        return <HomePage />;
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[var(--sap-bg)]">
      <ShellBar onToggleSidebar={() => setSidebarOpen((o) => !o)} />

      <div className="flex flex-1 min-h-0 relative">
        <Sidebar
          open={sidebarOpen}
          onNavigate={() => {
            if (window.innerWidth < 1024) setSidebarOpen(false);
          }}
        />
        <main className="flex-1 min-w-0 p-4 sm:p-6 max-w-[1440px] mx-auto w-full">
          {renderPage()}
        </main>
      </div>

      <ToastContainer />
    </div>
  );
}

export default function App() {
  return (
    <AppProvider>
      <Workspace />
    </AppProvider>
  );
}
