import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "./api";

/** Busca periódica que pausa quando a aba fica oculta (economiza CPU do notebook). */
export function useConsulta<T>(caminho: string, intervaloMs = 0) {
  const [dados, setDados] = useState<T | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(true);
  const vivo = useRef(true);

  const recarregar = useCallback(async () => {
    try {
      const d = await api<T>(caminho);
      if (!vivo.current) return;
      setDados(d);
      setErro(null);
    } catch (e) {
      if (vivo.current) setErro((e as Error).message);
    } finally {
      if (vivo.current) setCarregando(false);
    }
  }, [caminho]);

  useEffect(() => {
    vivo.current = true;
    recarregar();
    if (!intervaloMs) return () => void (vivo.current = false);
    let id: number | undefined;
    const iniciar = () => {
      window.clearInterval(id);
      if (document.visibilityState === "visible") id = window.setInterval(recarregar, intervaloMs);
    };
    const aoVisibilidade = () => {
      if (document.visibilityState === "visible") recarregar();
      iniciar();
    };
    iniciar();
    document.addEventListener("visibilitychange", aoVisibilidade);
    return () => {
      vivo.current = false;
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", aoVisibilidade);
    };
  }, [recarregar, intervaloMs]);

  return { dados, erro, carregando, recarregar };
}

/** Rota simples por hash (#/conversar). Sem dependência de roteador. */
export function useRota() {
  const ler = () => window.location.hash.replace(/^#\/?/, "").split("?")[0] || "inicio";
  const [rota, setRota] = useState(ler);
  useEffect(() => {
    const f = () => setRota(ler());
    window.addEventListener("hashchange", f);
    return () => window.removeEventListener("hashchange", f);
  }, []);
  return rota;
}

export function useTema() {
  const [escuro, setEscuro] = useState(() => document.documentElement.classList.contains("dark"));
  const alternar = () => {
    const novo = !escuro;
    document.documentElement.classList.toggle("dark", novo);
    try {
      localStorage.setItem("soia-tema", novo ? "escuro" : "claro");
    } catch {
      /* navegador sem armazenamento: o tema vale só nesta visita */
    }
    setEscuro(novo);
  };
  return { escuro, alternar };
}
