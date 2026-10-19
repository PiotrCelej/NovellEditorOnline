"""Atrament: dependency-free, cross-platform server for the offline PWA."""
from __future__ import annotations

import argparse
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import ssl
from urllib.parse import unquote, urlsplit

ROOT = Path(__file__).resolve().parent


class AppHandler(SimpleHTTPRequestHandler):
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map,
                      '.js': 'text/javascript; charset=utf-8',
                      '.webmanifest': 'application/manifest+json',
                      '.svg': 'image/svg+xml'}

    def translate_path(self, path):
        route = unquote(urlsplit(path).path)
        if route in ('/', '/index.html'):
            return str(ROOT / 'templates' / 'index.html')
        if route in ('/sw.js', '/manifest.webmanifest'):
            return str(ROOT / 'static' / route[1:])
        if route.startswith('/static/'):
            candidate = (ROOT / route.lstrip('/')).resolve()
            if candidate.is_relative_to(ROOT / 'static'):
                return str(candidate)
        return str(ROOT / '__not_a_public_file__')

    def list_directory(self, path):
        self.send_error(404)
        return None

    def end_headers(self):
        self.send_header('Cache-Control', 'no-cache')
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('Referrer-Policy', 'strict-origin-when-cross-origin')
        self.send_header('Content-Security-Policy',
                         "default-src 'self'; script-src 'self' https://accounts.google.com/gsi/client; "
                         "style-src 'self' https://accounts.google.com; img-src 'self' data:; "
                         "connect-src 'self' https://www.googleapis.com https://accounts.google.com; "
                         "frame-src https://accounts.google.com; object-src 'none'; base-uri 'self'; "
                         "form-action 'self'; frame-ancestors 'none'")
        super().end_headers()


def main():
    parser = argparse.ArgumentParser(description='Atrament — pracownia opowieści')
    parser.add_argument('--host', default='127.0.0.1')
    parser.add_argument('--port', type=int, default=8000)
    parser.add_argument('--cert', help='PEM certificate for HTTPS (Android/network access)')
    parser.add_argument('--key', help='PEM private key')
    args = parser.parse_args()
    if bool(args.cert) != bool(args.key):
        parser.error('--cert and --key must be supplied together')
    server = ThreadingHTTPServer((args.host, args.port), partial(AppHandler, directory=str(ROOT)))
    if args.cert:
        context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        context.load_cert_chain(args.cert, args.key)
        server.socket = context.wrap_socket(server.socket, server_side=True)
    print(f"Atrament: {'https' if args.cert else 'http'}://{args.host}:{server.server_port}", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == '__main__':
    main()
