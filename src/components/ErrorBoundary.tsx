import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { AdnsEmblem } from './AdnsEmblem';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
  isPermissionError: boolean;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      message: '',
      isPermissionError: false,
    };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let message = error.message || 'Ocorreu um erro inesperado na aplicação.';
    let isPermissionError = false;

    try {
      const parsed = JSON.parse(error.message) as { error?: string; path?: string };
      if (parsed && typeof parsed.error === 'string') {
        isPermissionError = parsed.error.toLowerCase().includes('permission');
        message = isPermissionError
          ? `Permissão insuficiente ao acessar "${parsed.path ?? 'dados'}". Verifique se sua conta está autorizada e se as regras do Firestore estão publicadas em adns-homologacao.`
          : parsed.error;
      }
    } catch {
      isPermissionError = message.toLowerCase().includes('permission');
    }

    return {
      hasError: true,
      message,
      isPermissionError,
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Erro capturado pelo ErrorBoundary:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#0A0A0D] text-[#F5F5F7] flex items-center justify-center p-4">
          <div className="max-w-lg w-full bg-[#141419] border border-[#B91C1C]/50 rounded-xl p-6 sm:p-8 space-y-5">
            <div className="flex items-center gap-3">
              <AdnsEmblem size="md" />
              <div>
                <p className="text-xs font-medium text-[#D4AF37]">
                  ADNTS – Gestão da Igreja
                </p>
                <h1 className="text-lg font-bold text-white">
                  {this.state.isPermissionError
                    ? 'Acesso ou permissão pendente no Firestore'
                    : 'Algo interrompeu esta tela'}
                </h1>
              </div>
            </div>

            <div className="p-4 rounded-lg bg-[#0A0A0D] border border-white/10 flex items-start gap-3 text-sm text-zinc-300 leading-relaxed">
              <AlertTriangle className="w-5 h-5 text-[#F87171] shrink-0 mt-0.5" />
              <span>{this.state.message}</span>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2.5 rounded-lg bg-[#D4AF37] hover:bg-[#E0BE4C] text-[#0A0A0D] text-sm font-bold transition-colors cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                Recarregar sistema
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
