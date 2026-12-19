import { Component, type ReactNode } from 'react';

/** Un fallo del panel no deja la pantalla en blanco: los borradores están a salvo en el navegador. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { message: string | null }> {
  override state = { message: null };

  static getDerivedStateFromError(error: unknown): { message: string } {
    return { message: error instanceof Error ? error.message : String(error) };
  }

  override render(): ReactNode {
    if (this.state.message === null) return this.props.children;
    return (
      <div role="alert" className="mx-auto max-w-xl p-8">
        <h1 className="text-lg font-semibold">El panel ha fallado</h1>
        <p className="mt-1 text-muted">
          Tus cambios siguen guardados en este navegador. Vuelve a cargar para continuar.
        </p>
        <p className="my-4 font-mono text-[13px] text-danger">{this.state.message}</p>
        <button type="button" className="ap-button ap-button-primary" onClick={() => location.reload()}>
          Volver a cargar
        </button>
      </div>
    );
  }
}
