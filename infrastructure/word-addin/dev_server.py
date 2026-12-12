"""Loopback-only HTTPS reverse proxy for the local Word task pane.

Generate a localhost leaf certificate with --prepare. Trust/sideload are separate,
explicit setup actions documented in docs/WORD-ADDIN-SETUP.md.
"""
import argparse
from datetime import datetime, timedelta, timezone
from http.client import HTTPConnection
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import ipaddress
from pathlib import Path
import ssl

ROOT = Path(__file__).resolve().parents[2]
CERT_DIR = ROOT / ".local/word-addin"


def prepare():
    from cryptography import x509
    from cryptography.hazmat.primitives import hashes, serialization
    from cryptography.hazmat.primitives.asymmetric import rsa
    from cryptography.x509.oid import NameOID, ExtendedKeyUsageOID
    CERT_DIR.mkdir(parents=True, exist_ok=True)
    if (CERT_DIR / "localhost.crt").exists() or (CERT_DIR / "localhost.key").exists():
        raise SystemExit("Existing certificate/key retained. Review expiry before replacing them.")
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    name = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, "A.T.A. localhost Word development")])
    now = datetime.now(timezone.utc)
    cert = (x509.CertificateBuilder().subject_name(name).issuer_name(name).public_key(key.public_key())
        .serial_number(x509.random_serial_number()).not_valid_before(now - timedelta(minutes=5))
        .not_valid_after(now + timedelta(days=90))
        .add_extension(x509.SubjectAlternativeName([x509.DNSName("localhost"), x509.IPAddress(ipaddress.ip_address("127.0.0.1"))]), critical=False)
        .add_extension(x509.BasicConstraints(ca=False, path_length=None), critical=True)
        .add_extension(x509.ExtendedKeyUsage([ExtendedKeyUsageOID.SERVER_AUTH]), critical=False)
        .sign(key, hashes.SHA256()))
    (CERT_DIR / "localhost.key").write_bytes(key.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, serialization.NoEncryption()))
    (CERT_DIR / "localhost.crt").write_bytes(cert.public_bytes(serialization.Encoding.PEM))
    (CERT_DIR / "localhost.cer").write_bytes(cert.public_bytes(serialization.Encoding.DER))
    print("Prepared local-only leaf certificate; SHA-256:", cert.fingerprint(hashes.SHA256()).hex())


def serve(port, upstream):
    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *args): pass  # Do not log document paths, tokens or bodies.
        def forward(self):
            if self.headers.get("Host", "").split(":")[0] not in ("localhost", "127.0.0.1"):
                self.send_error(400); return
            if not self.path.startswith("/") or self.path.startswith("//"):
                self.send_error(400); return
            try:
                size = int(self.headers.get("Content-Length", "0"))
                if not 0 <= size <= 250000: self.send_error(413); return
                body = self.rfile.read(size) if size else None
                headers = {k: v for k, v in self.headers.items() if k.lower() in ("content-type", "authorization", "accept")}
                conn = HTTPConnection("127.0.0.1", upstream, timeout=30)
                try:
                    conn.request(self.command, self.path, body=body, headers=headers)
                    response = conn.getresponse(); data = response.read()
                    self.send_response(response.status)
                    self.send_header("Content-Type", response.getheader("Content-Type", "application/octet-stream"))
                    self.send_header("Content-Length", str(len(data)))
                    self.send_header("Cache-Control", "no-store")
                    self.send_header("X-Content-Type-Options", "nosniff")
                    self.end_headers(); self.wfile.write(data)
                finally: conn.close()
            except Exception:
                self.send_error(502, "Local app unavailable")
        do_GET = do_POST = forward
    server = ThreadingHTTPServer(("127.0.0.1", port), Handler)
    tls = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    tls.minimum_version = ssl.TLSVersion.TLSv1_2
    tls.load_cert_chain(str(CERT_DIR / "localhost.crt"), str(CERT_DIR / "localhost.key"))
    server.socket = tls.wrap_socket(server.socket, server_side=True)
    print(f"Local Word pane: https://localhost:{port}/word-addin/taskpane.html", flush=True)
    server.serve_forever()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--prepare", action="store_true")
    parser.add_argument("--port", type=int, default=3443)
    parser.add_argument("--upstream-port", type=int, default=3000)
    args = parser.parse_args()
    if args.prepare: prepare()
    else: serve(args.port, args.upstream_port)
