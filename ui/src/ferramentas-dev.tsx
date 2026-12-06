// Carregado apenas em `npm run dev` (ver App.tsx). Não entra no build da ISO.
import { Agentation } from "agentation";
import { Retune } from "retune";

export default function FerramentasDev() {
  return (
    <>
      {/* anotações visuais para agentes de código (copia seletor + comentário) */}
      <Agentation />
      {/* ajuste visual ao vivo: Alt+D liga o modo de edição */}
      <Retune />
    </>
  );
}
