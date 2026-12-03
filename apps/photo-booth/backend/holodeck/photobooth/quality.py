"""Review group images for obvious anatomical artifacts before delivery."""
import base64
import json
import logging

from ..config import settings

logger = logging.getLogger(__name__)


def has_anatomy_artifact(image: bytes) -> bool:
    from openai import OpenAI

    client = OpenAI(api_key=settings.openai_api_key, timeout=40, max_retries=0)
    schema = {
        'type': 'object', 'additionalProperties': False,
        'properties': {'artifacts': {'type': 'boolean'}, 'details': {'type': 'string'}},
        'required': ['artifacts', 'details'],
    }
    response = client.responses.create(
        model=settings.openai_vision_model,
        instructions=('Inspect this generated group photo for clear anatomical artifacts such as extra, '
                      'missing, or disconnected arms, hands, fingers, faces, or duplicated people. '
                      'An isolated hand or arm with no plausible owner is an artifact. '
                      'Describe the location. If unsure, say so.'),
        input=[{'role': 'user', 'content': [
            {'type': 'input_text', 'text': 'Check the image for anatomical artifacts, especially stray hands.'},
            {'type': 'input_image', 'image_url': 'data:image/jpeg;base64,' + base64.b64encode(image).decode(), 'detail': 'high'},
        ]}],
        text={'format': {'type': 'json_schema', 'name': 'artifact_review', 'schema': schema, 'strict': True}},
        reasoning={'effort': 'low'}, max_output_tokens=4000,
    )
    result = json.loads(response.output_text)
    return bool(result['artifacts'])


def render_checked(render, prompt: str) -> tuple[bytes, str]:
    """Try a replacement once; report an unresolved or unavailable review."""
    for attempt in range(2):
        suffix = (' Keep limbs anatomically plausible: no stray or disconnected hands or arms; '
                  'each visible hand belongs clearly to one person.' if attempt else '')
        image = render(prompt + suffix)
        try:
            flagged = has_anatomy_artifact(image)
        except Exception as exc:
            logger.warning('Group image quality check failed: %s', type(exc).__name__)
            return image, 'unavailable'
        if not flagged:
            return image, 'checked'
    return image, 'flagged'
