import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    message: '',
  };

  public static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error.message || 'Ocorreu um erro inesperado no sistema.',
    };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    console.error('Erro capturado pelo ErrorBoundary:', error, errorInfo);
  }

  private handleReload = (): void => {
    this.setState({ hasError: false, message: '' });
    window.location.reload();
  };

  public render(): ReactNode {
    if (this.state.hasError) {
      let friendlyMessage =
        'Não foi possível concluir a operação solicitada. Verifique sua conexão ou permissões de acesso.';
      try {
        const parsed = JSON.parse(this.state.message);
        if (parsed?.error && String(parsed.error).toLowerCase().includes('permission')) {
          friendlyMessage =
            'Acesso negado pelas regras de segurança. Confirme se você está autenticado com uma conta autorizada da secretaria.';
        }
      } catch {
        // Mensagem de texto simples
      }

      return (
        <div className="min-h-screen bg-[#0B0B0E] text-white flex items-center justify-center p-6">
          <div className="w-full max-w-lg bg-[#16161B] border border-white/10 rounded-xl p-8 text-center">
            <div className="mx-auto mb-5 w-12 h-12 rounded-lg bg-[#B91C1C]/15 border border-[#B91C1C]/40 flex items-center justify-center text-[#EF4444]">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <h1 className="text-xl font-bold text-white mb-2">
              Erro de processamento
            </h1>
            <p className="text-sm text-zinc-300 leading-relaxed mb-6">
              {friendlyMessage}
            </p>
            <button
              type="button"
              onClick={this.handleReload}
              className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 rounded-lg bg-[#C8A24A] text-[#0B0B0E] text-sm font-semibold hover:bg-[#D4AF37] transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              Recarregar sistema
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
