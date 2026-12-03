import io
import json
import unittest
from types import SimpleNamespace
from unittest.mock import patch

from PIL import Image

from app import create_app
from app.api.image_review import _validate


class LayoutReviewTests(unittest.TestCase):
    def setUp(self):
        app = create_app()
        app.config.update(TESTING=True, IMAGE_REVIEW_ENABLED=True, IMAGE_REVIEW_MODEL="gpt-4o-mini",
                          LLM_PROVIDER="openai", LLM_BASE_URL="https://api.openai.com/v1", LLM_API_KEY="synthetic-test")
        self.app = app
        self.client = app.test_client()
        self.headers = {"X-MiroFish-Intent": "analyze-layout"}
        self.fixture = {"index": 1, "observations": "藍底標題", "layout": "先看到上方", "fixes": "微調副標",
                        "hotspots": [
                            {"x": 20, "y": 15, "kind": "attention", "label": "標題", "reason": "較大"},
                            {"x": 150, "y": 15, "kind": "attention", "label": "座標錯誤", "reason": "較大"},
                        ]}

    def png(self):
        buf = io.BytesIO()
        Image.new("RGB", (64, 64), "navy").save(buf, "PNG")
        buf.seek(0)
        return buf

    def send(self, data, *, headers=None, **kw):
        return self.client.post("/api/image-review/analyze", data=data, headers=headers or self.headers, **kw)

    @patch("app.api.image_review.OpenAI")
    def test_requires_consent_and_blocks_untrusted_origin(self, ai):
        data = {"images": (self.png(), "a.png")}
        self.assertEqual(self.send(data).status_code, 400)
        data = {"images": (self.png(), "a.png"), "consent": "true"}
        self.assertEqual(self.send(data, headers={**self.headers, "Origin": "https://example.org"}).status_code, 403)
        ai.assert_not_called()

    @patch("app.api.image_review.OpenAI")
    def test_disabled_or_alternate_provider_does_not_send(self, ai):
        self.app.config["LLM_BASE_URL"] = "https://example.org/v1"
        self.assertEqual(self.send({"images": (self.png(), "a.png"), "consent": "true"}).status_code, 503)
        ai.assert_not_called()

    @patch("app.api.image_review.OpenAI")
    def test_invalid_image_rejected_before_api(self, ai):
        result = self.send({"images": (io.BytesIO(b"fake"), "wrong.png"), "consent": "true"})
        self.assertEqual(result.status_code, 400)
        ai.assert_not_called()

    @patch("app.api.image_review.OpenAI")
    def test_valid_image_uses_image_input_and_filters_hotspots(self, ai):
        completion = ai.return_value.__enter__.return_value.chat.completions.create
        completion.return_value = SimpleNamespace(choices=[SimpleNamespace(
            message=SimpleNamespace(content=json.dumps({"images": [self.fixture]})))])
        result = self.send({"images": (self.png(), "local-private-filename.png"), "consent": "true", "audience": "熟齡觀眾", "context": "現場帶看後翻閱"})
        self.assertEqual(result.status_code, 200)
        self.assertEqual(len(result.json["data"]["images"][0]["hotspots"]), 1)
        args = completion.call_args.kwargs
        self.assertFalse(args["store"])
        self.assertTrue(args["messages"][1]["content"][-1]["image_url"]["url"].startswith("data:image/jpeg;base64,"))
        self.assertIn("熟齡觀眾", args["messages"][1]["content"][0]["text"])
        self.assertIn("現場帶看後翻閱", args["messages"][1]["content"][0]["text"])
        self.assertNotIn("local-private-filename", str(args))

    def test_image_order_and_blank_required_text(self):
        with self.assertRaises(ValueError):
            _validate({"images": [dict(self.fixture, index=2)]}, 1)
        with self.assertRaises(ValueError):
            _validate({"images": [dict(self.fixture, layout="  ")]}, 1)


if __name__ == "__main__":
    unittest.main()
