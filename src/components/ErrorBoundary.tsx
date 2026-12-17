import React from 'react';

interface ErrorBoundaryProps {
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || 'Ocorreu um erro inesperado na aplicação.',
    };
  }

  render() {
    if (this.state.hasError) {
      const msg = this.state.message || '';
      const lower = msg.toLowerCase();
      let friendlyMessage = 'Ocorreu um erro ao carregar ou sincronizar seus dados.';
      if (msg.includes('Missing or insufficient permissions')) {
        friendlyMessage =
          'Permissão insuficiente no Firestore. Verifique se você entrou com uma conta Google verificada.';
      } else if (msg.includes('Quota exceeded')) {
        friendlyMessage =
          'A cota gratuita diária do Firestore foi atingida. Ela será redefinida automaticamente no próximo ciclo.';
      } else if (
        lower.includes('dynamically imported module') ||
        lower.includes('chunkloaderror') ||
        lower.includes('loading chunk') ||
        lower.includes('importing a module script failed')
      ) {
        friendlyMessage =
          'Uma nova versão do NotaViva foi publicada ou você ficou sem conexão ao abrir este recurso. Recarregue o aplicativo para continuar.';
      }

      return (
        <div className="min-h-screen flex items-center justify-center p-6 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100">
          <div className="max-w-md w-full p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 space-y-4">
            <h1 className="font-display text-lg font-bold">Algo interrompeu o NotaViva</h1>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {friendlyMessage}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold transition-colors"
            >
              Recarregar aplicativo
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
