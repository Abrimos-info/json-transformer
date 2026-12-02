"""Cliente mínimo de OpenSearch. Lee la URI con credenciales de la variable de entorno que indique
OPENSEARCH_URI_VAR (por defecto OPENSEARCH_URI). Nunca imprime la URI."""
import base64
import json
import os
import urllib.error
import urllib.parse
import urllib.request

_p = urllib.parse.urlsplit(os.environ[os.environ.get("OPENSEARCH_URI_VAR", "OPENSEARCH_URI")])
BASE = f"{_p.scheme}://{_p.hostname}" + (f":{_p.port}" if _p.port else "")
AUTH = "Basic " + base64.b64encode(
    f"{urllib.parse.unquote(_p.username)}:{urllib.parse.unquote(_p.password)}".encode()).decode()


def q(metodo, ruta, cuerpo=None, timeout=300):
    req = urllib.request.Request(BASE + ruta, data=json.dumps(cuerpo).encode() if cuerpo is not None else None,
                                 method=metodo, headers={"Authorization": AUTH, "Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return json.load(r)
    except urllib.error.HTTPError as e:
        return {"_error": e.code, "_body": e.read().decode()[:600]}
