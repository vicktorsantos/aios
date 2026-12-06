import * as React from "react";
import { Loader2 } from "lucide-react";
import soiaTinta from "@/assets/soia-tinta.png";
import soiaCreme from "@/assets/soia-creme.png";
import { api } from "@/lib/api";
import { CarameloAnimado, type Humor } from "@/components/caramelo-animado";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";

export function Login({ aoEntrar }: { aoEntrar: () => void }) {
  const [usuario, setUsuario] = React.useState("admin");
  const [senha, setSenha] = React.useState("");
  const [erro, setErro] = React.useState<string | null>(null);
  const [enviando, setEnviando] = React.useState(false);
  const [humor, setHumor] = React.useState<Humor>("calmo");

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setEnviando(true);
    setErro(null);
    try {
      await api("/api/login", { method: "POST", body: JSON.stringify({ usuario, senha }) });
      setHumor("feliz");
      window.setTimeout(aoEntrar, 450);
    } catch (er) {
      setErro((er as Error).message);
      setSenha("");
      setHumor("assustado");
    } finally {
      setEnviando(false);
    }
  }

  return (
    <main className="grid min-h-dvh place-items-center px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="flex flex-col items-center text-center">
          <CarameloAnimado humor={humor} tamanho={104} aoCarinho={() => setHumor("feliz")} />
          <img src={soiaTinta} alt="SOIA" className="mt-3 h-9 w-auto dark:hidden" />
          <img src={soiaCreme} alt="SOIA" className="mt-3 hidden h-9 w-auto dark:block" />
          <p className="mt-2 text-sm text-texto-suave">Sistema Operacional de IA</p>
        </div>
        <form onSubmit={enviar} className="mt-8 rounded-xl border bg-superficie p-6" noValidate>
          <div>
            <Label htmlFor="usuario">Usuário</Label>
            <Input id="usuario" autoComplete="username" value={usuario} onChange={(e) => setUsuario(e.target.value)} required />
          </div>
          <div className="mt-4">
            <Label htmlFor="senha">Senha do painel</Label>
            <Input
              id="senha"
              type="password"
              autoComplete="current-password"
              value={senha}
              onChange={(e) => { setSenha(e.target.value); if (humor === "assustado") setHumor("atento"); }}
              onFocus={() => setHumor("atento")}
              onBlur={() => setHumor("calmo")}
              aria-invalid={!!erro}
              aria-describedby={erro ? "erro-login" : undefined}
              autoFocus
              required
            />
          </div>
          {erro && (
            <p id="erro-login" role="alert" className="mt-3 text-sm text-perigo">{erro}</p>
          )}
          <Button type="submit" className="mt-6 w-full" disabled={enviando || !senha}>
            {enviando ? <><Loader2 className="animate-spin" /> Entrando…</> : "Entrar"}
          </Button>
        </form>
        <p className="mt-5 text-center text-xs leading-5 text-texto-suave">
          Esqueceu a senha? No terminal do notebook, rode <code className="font-mono">sudo soia setup</code>.
        </p>
      </div>
    </main>
  );
}
