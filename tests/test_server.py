import threading
import unittest
from http.client import HTTPConnection
from http.server import ThreadingHTTPServer
from app import AppHandler


class ServerTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = ThreadingHTTPServer(('127.0.0.1', 0), AppHandler)
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()
        cls.thread.join()

    def get(self, path):
        connection = HTTPConnection('127.0.0.1', self.server.server_port)
        connection.request('GET', path)
        response = connection.getresponse()
        data = response.read()
        connection.close()
        return response, data

    def test_app_and_security_headers(self):
        response, data = self.get('/')
        self.assertEqual(response.status, 200)
        self.assertIn('Atrament'.encode(), data)
        self.assertIn("frame-ancestors 'none'", response.headers['Content-Security-Policy'])
        self.assertEqual(response.headers['X-Content-Type-Options'], 'nosniff')

    def test_private_files_and_traversal_not_served(self):
        for path in ['/app.py', '/README.md', '/.git/config', '/static/../app.py', '/static/%2e%2e/app.py', '/static/', '/templates/']:
            with self.subTest(path=path):
                self.assertEqual(self.get(path)[0].status, 404)

    def test_offline_shell_assets_exist(self):
        for path in ['/static/whiteboard.js', '/static/scrivener.js', '/static/scrivener-ui.js', '/static/operation-progress.js', '/static/locales/de.js', '/static/locales/fr.js', '/static/locales/es.js', '/static/background.js', '/static/save-worker.js', '/static/save-tasks.js']:
            with self.subTest(path=path):
                self.assertEqual(self.get(path)[0].status, 200)
        for path in ['/sw.js', '/manifest.webmanifest', '/static/app.js', '/static/model.js', '/static/editor.js', '/static/storage.js', '/static/archive.js', '/static/i18n.js', '/static/focus.js', '/static/notes.js', '/static/locales/pl.js', '/static/locales/en.js', '/static/style.css', '/static/icon.svg', '/static/icon-192.png', '/static/icon-512.png']:
            with self.subTest(path=path):
                self.assertEqual(self.get(path)[0].status, 200)


if __name__ == '__main__':
    unittest.main()
