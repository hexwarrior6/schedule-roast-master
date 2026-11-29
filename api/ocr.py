"""Production OCR preprocessing endpoint. Raw binary image POST with bounded input and per-instance throttling."""
import hmac
import json
import os
import time
from threading import Lock
from http.server import BaseHTTPRequestHandler
from urllib.parse import urlparse, parse_qs

ATTEMPTS = {}
ATTEMPTS_LOCK = Lock()

class handler(BaseHTTPRequestHandler):
    def respond(self,status,obj):
        data=json.dumps(obj,ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type","application/json; charset=utf-8")
        self.send_header("Cache-Control","no-store")
        self.send_header("Content-Length",str(len(data)))
        self.end_headers()
        self.wfile.write(data)
    def allowed(self):
        expected=os.getenv("ANALYSIS_ACCESS_CODE","")
        if expected and not hmac.compare_digest(self.headers.get("x-analysis-code","").encode(),expected.encode()):
            self.respond(401,{"error":"Access code required"});return False
        forwarded=self.headers.get("x-vercel-forwarded-for") or self.headers.get("x-forwarded-for") or ""
        ip=forwarded.split(",")[0].strip() or (self.client_address[0] if self.client_address else "local")
        now=time.monotonic()
        with ATTEMPTS_LOCK:
            expired=[key for key,value in ATTEMPTS.items() if value[1]<=now]
            for key in expired: ATTEMPTS.pop(key,None)
            count,until=ATTEMPTS.get(ip,(0,now+60.0))
            if count>=30:
                self.respond(429,{"error":"Too many OCR requests; retry later"})
                return False
            ATTEMPTS[ip]=(count+1,until)
        return True
    def do_GET(self):
        # Synthetic smoke tests and the learned table-model path are preview-only.
        if os.getenv("VERCEL_ENV")=="production":
            self.respond(404,{"error":"Not found"});return
        if not self.allowed():return
        try:
            if parse_qs(urlparse(self.path).query).get("topology")==["1"]:
                from ocr_engine.topology import smoke
            else:
                from ocr_engine.engine import smoke
            self.respond(200,smoke())
        except Exception as exc:
            print("OCR smoke failure:",type(exc).__name__)
            self.respond(500,{"error":"OCR initialization or smoke test failed","type":type(exc).__name__})
    def do_POST(self):
        if not self.allowed():return
        try:
            n=int(self.headers.get("Content-Length","0"))
        except ValueError:n=0
        if not 0<n<=3*1024*1024:
            self.respond(413,{"error":"Upload PNG, JPEG or WebP up to 3 MB"});return
        try:
            from ocr_engine.engine import decode,recognize,refine_regions
            try:image=decode(self.rfile.read(n))
            except (ValueError,OSError):
                self.respond(400,{"error":"Invalid or oversized image"});return
            params=parse_qs(urlparse(self.path).query)
            # Production serves only the bounded OCR + OpenCV geometry path used by the UI.
            # Preview-only crop refinement and RapidTable model loading stay unavailable.
            if os.getenv("VERCEL_ENV")=="production" and (params.get("topology")!=["geometry"] or "regions" in params):
                self.respond(404,{"error":"Not found"});return
            if "regions" in params:
                try:
                    regions=json.loads(params["regions"][0])
                    self.respond(200,refine_regions(image,regions))
                except (ValueError,TypeError,KeyError):
                    self.respond(400,{"error":"Invalid crop regions"})
                return
            report=recognize(image)
            if params.get("layout")==["1"]:
                try:
                    from ocr_engine.layout import build_layout
                    report["layout"]=build_layout(image,report)
                except Exception as exc:
                    if params.get("resilient")!=["1"]:raise
                    print("Layout stage failure:",type(exc).__name__)
                    report["layoutError"]="Layout stage failed: "+type(exc).__name__
            if params.get("topology")==["1"]:
                from ocr_engine.topology import both
                report["topology"]=both(image,report,report.get("layout"))
            if params.get("topology")==["geometry"]:
                try:
                    from ocr_engine.topology import local_topology
                    geometry=local_topology(image,report,report.get("layout"))
                    report["topology"]={"geometry":geometry,"learned":{"status":"unresolved","source":"not requested","cells":[],"ticks":[],"elapsedMs":0}}
                except Exception as exc:
                    print("Geometry stage failure:",type(exc).__name__)
                    report["layoutError"]="Geometry stage failed: "+type(exc).__name__
            self.respond(200,report)
        except Exception as exc:
            print("OCR inference failure:",type(exc).__name__)
            self.respond(500,{"error":"OCR inference failed","type":type(exc).__name__})
