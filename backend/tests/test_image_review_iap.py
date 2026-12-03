"""Verify IAP authorization with a synthetic signing key; never call Google or OpenAI."""
import importlib.util
from pathlib import Path
import time
from types import SimpleNamespace
import unittest
from unittest.mock import patch

from cryptography.hazmat.primitives.asymmetric import ec
from flask import Flask
import jwt

spec = importlib.util.spec_from_file_location(
    "image_review_unit", Path(__file__).resolve().parents[1] / "app/api/image_review.py")
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


class IapImageReviewTests(unittest.TestCase):
    def setUp(self):
        self.key = ec.generate_private_key(ec.SECP256R1())
        self.app = Flask(__name__)
        self.app.config.update(IMAGE_REVIEW_ENABLED=True, LLM_PROVIDER="openai",
                               LLM_API_KEY="test", LLM_BASE_URL="https://api.openai.com/v1",
                               IMAGE_REVIEW_IAP_AUDIENCE="/projects/123/locations/test/services/test",
                               IMAGE_REVIEW_IAP_EMAIL="owner@example.test")
        self.app.register_blueprint(module.bp, url_prefix="/api/image-review")
        self.client = self.app.test_client()
        self.url = "https://private.example.test"
        self.mock = patch.object(module._IAP_KEYS, "get_signing_key_from_jwt",
                                 return_value=SimpleNamespace(key=self.key.public_key()))
        self.mock.start()
        self.addCleanup(self.mock.stop)

    def token(self, key=None, **kw):
        now = int(time.time())
        payload = dict(aud=self.app.config["IMAGE_REVIEW_IAP_AUDIENCE"], sub="user",
                       iss=module.IAP_ISSUER, email="owner@example.test", iat=now, exp=now+300)
        payload.update(kw)
        return jwt.encode(payload, key or self.key, algorithm="ES256", headers={"kid":"test"})

    def enabled(self, **headers):
        return self.client.get("/api/image-review/status", base_url=self.url,
                               headers=headers).json["data"]["enabled"]

    def test_only_correct_signed_owner_is_accepted(self):
        self.assertTrue(self.enabled(**{"X-Goog-IAP-JWT-Assertion":self.token()}))
        self.assertFalse(self.enabled(**{"X-Goog-Authenticated-User-Email":"owner@example.test"}))
        for invalid in (self.token(aud="wrong"), self.token(iss="wrong"),
                        self.token(email="stranger@example.test"), self.token(exp=1),
                        self.token(key=ec.generate_private_key(ec.SECP256R1()))):
            self.assertFalse(self.enabled(**{"X-Goog-IAP-JWT-Assertion":invalid}))

    def test_valid_identity_still_requires_same_origin_and_explicit_consent(self):
        h={"X-Goog-IAP-JWT-Assertion":self.token(),"X-MiroFish-Intent":"analyze-layout"}
        self.assertFalse(self.enabled(**h, Origin="https://cross.example.test"))
        with patch.object(module,"OpenAI") as ai:
            res=self.client.post("/api/image-review/analyze",base_url=self.url,headers=h)
            self.assertEqual(res.status_code,400)
            ai.assert_not_called()


if __name__ == "__main__":
    unittest.main()
