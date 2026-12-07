import importlib.util
import os
import tempfile
import unittest
from pathlib import Path


REPO = Path(__file__).resolve().parents[1]
DASHBOARD_PATH = REPO / "iso/config/includes.chroot/opt/agentos/dashboard/app.py"


class DashboardConversationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp = tempfile.TemporaryDirectory()
        os.environ["AGENTOS_CONVERSAS_DB"] = str(Path(cls.temp.name) / "conversas.db")
        spec = importlib.util.spec_from_file_location("soia_dashboard_test", DASHBOARD_PATH)
        cls.dashboard = importlib.util.module_from_spec(spec)
        assert spec.loader is not None
        spec.loader.exec_module(cls.dashboard)

    @classmethod
    def tearDownClass(cls):
        cls.temp.cleanup()

    def test_titulo_usa_primeira_pergunta_e_limita_tamanho(self):
        mensagens = [{"role": "user", "content": "  Uma pergunta importante  "}]
        self.assertEqual("Uma pergunta importante", self.dashboard._titulo_conversa(mensagens, ""))
        self.assertEqual(80, len(self.dashboard._titulo_conversa([{"role": "user", "content": "x" * 200}], "")))

    def test_validacao_rejeita_mensagem_invalida(self):
        with self.assertRaises(self.dashboard.HTTPException):
            self.dashboard._mensagens_validas([{"role": "system", "content": "não permitido"}])

    def test_catalogo_de_modulos_tem_nucleos_previstos(self):
        catalogo = self.dashboard.modulos(None)["modulos"]
        ids = {m["id"] for m in catalogo}
        self.assertTrue({"core", "cia", "devlab", "testlab", "office", "studio", "publisher"} <= ids)

    def test_exportadores_geram_docx_e_pdf(self):
        docx = self.dashboard._docx_bytes("Título", "Linha 1\nLinha 2")
        pdf = self.dashboard._pdf_bytes("Título", "Linha 1")
        self.assertTrue(docx.startswith(b"PK"))
        self.assertTrue(pdf.startswith(b"%PDF-1.4"))

    def test_banco_de_conversas_grava_e_le(self):
        cid = "12345678-1234-5678-1234-567812345678"
        mensagens = self.dashboard._mensagens_validas([{"role": "user", "content": "Olá"}])
        with self.dashboard._db_conversas() as con:
            con.execute("INSERT INTO conversas VALUES(?,?,?,?,?,?)", (cid, "Olá", "auto", "[]", 1, 2))
        with self.dashboard._db_conversas() as con:
            row = con.execute("SELECT id, titulo FROM conversas WHERE id=?", (cid,)).fetchone()
        self.assertEqual((cid, "Olá"), (row["id"], row["titulo"]))
        self.assertEqual("Olá", mensagens[0]["content"])


if __name__ == "__main__":
    unittest.main()
