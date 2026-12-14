import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  {children: React.ReactNode},
  ErrorBoundaryState
> {
  constructor(props: {children: React.ReactNode}) {
    super(props);
    this.state = {hasError: false, message: ''};
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {hasError: true, message: error.message || 'Une erreur inattendue est survenue'};
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          dir="ltr"
          className="min-h-screen bg-[#F6F7F5] flex items-center justify-center p-6"
        >
          <div className="w-full max-w-md rounded-2xl bg-white border border-[#E2E5E0] p-6 text-center space-y-4">
            <h2 className="text-xl font-bold text-[#181C1A]">Impossible de continuer</h2>
            <p className="text-sm text-[#5C6660] leading-relaxed">
              Une erreur technique s’est produite lors de la connexion ou du traitement des données.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="w-full min-h-[44px] rounded-xl bg-[#0F4C3A] text-white font-semibold text-sm hover:bg-[#0B3A2C] transition-colors"
            >
              Recharger l’application
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
