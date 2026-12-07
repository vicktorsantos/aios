import importlib.util
import os
import tempfile
import unittest
from pathlib import Path


REPO = Path(__file__).resolve().parents[1]
GATEWAY_PATH = REPO / "iso/config/includes.chroot/opt/agentos/gateway/gateway.py"


class GatewayTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp = tempfile.TemporaryDirectory()
        base = Path(cls.temp.name)
        secret = base / "gateway.secret"
        secret.write_bytes(b"segredo-de-teste-suficientemente-longo")
        os.environ.update(
            AGENTOS_GATEWAY_DB=str(base / "gateway.db"),
            AGENTOS_SEGREDO=str(secret),
            AGENTOS_GATEWAY_CONF=str(base / "gateway.toml"),
        )
        spec = importlib.util.spec_from_file_location("soia_gateway_test", GATEWAY_PATH)
        cls.gateway = importlib.util.module_from_spec(spec)
        assert spec.loader is not None
        spec.loader.exec_module(cls.gateway)

    @classmethod
    def tearDownClass(cls):
        cls.temp.cleanup()

    def test_identifica_provedor_pelo_modelo(self):
        g = self.gateway
        self.assertEqual(("anthropic", "claude-sonnet-5-5"), g.provedor_do_modelo("claude-sonnet-5-5"))
        self.assertEqual(("openai", "gpt-5"), g.provedor_do_modelo("gpt-5"))
        self.assertEqual(("google", "gemini-3-pro"), g.provedor_do_modelo("gemini-3-pro"))
        self.assertEqual(("openrouter", "meta/modelo"), g.provedor_do_modelo("openrouter:meta/modelo"))

    def test_extrai_texto_de_blocos(self):
        conteudo = [
            {"type": "text", "text": "Olá"},
            {"type": "tool_result", "content": [{"type": "text", "text": "resultado"}]},
            {"type": "tool_use", "input": {"cidade": "Fortaleza"}},
        ]
        texto = self.gateway.texto_de(conteudo)
        self.assertIn("Olá", texto)
        self.assertIn("resultado", texto)
        self.assertIn('"cidade": "Fortaleza"', texto)

    def test_roteia_pergunta_simples_para_modelo_local(self):
        corpo = {"model": "auto", "messages": [{"role": "user", "content": "Olá, tudo bem?"}]}
        cfg = self.gateway.conf_agente("teste")
        self.assertEqual(("local", cfg["modelo_local"]), self.gateway.escolher(corpo, cfg))

    def test_roteia_ferramentas_e_codigo_para_nuvem(self):
        cfg = self.gateway.conf_agente("teste")
        com_ferramenta = {
            "model": "auto",
            "messages": [{"role": "user", "content": "Qual é o tempo?"}],
            "tools": [{"name": "clima"}],
        }
        com_codigo = {"model": "auto", "messages": [{"role": "user", "content": "Revise este código"}]}
        esperado = ("nuvem", cfg["modelo_nuvem_padrao"])
        self.assertEqual(esperado, self.gateway.escolher(com_ferramenta, cfg))
        self.assertEqual(esperado, self.gateway.escolher(com_codigo, cfg))

    def test_cache_expira_e_token_e_deterministico(self):
        g = self.gateway
        resposta = {"id": "msg_1", "content": [{"type": "text", "text": "ok"}]}
        g.cache_put("chave", resposta, 0.25)
        self.assertEqual((resposta, 0.25), g.cache_get("chave", 1))
        self.assertIsNone(g.cache_get("chave", -1))
        self.assertEqual(g.token_para("agente"), g.token_para("agente"))
        self.assertNotEqual(g.token_para("agente"), g.token_para("outro"))


if __name__ == "__main__":
    unittest.main()
