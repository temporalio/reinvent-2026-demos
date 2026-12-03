"""Review group images for obvious anatomical artifacts before delivery."""
import base64
import json
import logging

from ..config import settings

logger = logging.getLogger(__name__)


def review_group_frame(image: bytes) -> dict:
    from openai import OpenAI

    client = OpenAI(api_key=settings.openai_api_key, timeout=40, max_retries=0)
    schema = {
        'type': 'object', 'additionalProperties': False,
        'properties': {'artifacts': {'type': 'boolean'}, 'franchise': {'type': 'boolean'}, 'details': {'type': 'string'}},
        'required': ['artifacts', 'franchise', 'details'],
    }
    response = client.responses.create(
        model=settings.openai_vision_model,
        instructions=('Inspect this generated group photo for clear anatomical artifacts such as extra, '
                      'missing, or disconnected arms, hands, fingers, faces, or duplicated people. '
                      'An isolated hand or arm with no plausible owner is an artifact. '
                      'Also flag clear or likely recognizable third-party franchise imagery, especially Star Trek '
                      'Starfleet uniforms, delta-shaped communicator badges, and Enterprise-shaped ships. '
                      'Describe the location. If unsure, say so.'),
        input=[{'role': 'user', 'content': [
            {'type': 'input_text', 'text': 'Check for anatomical artifacts and recognizable franchise imagery.'},
            {'type': 'input_image', 'image_url': 'data:image/jpeg;base64,' + base64.b64encode(image).decode(), 'detail': 'high'},
        ]}],
        text={'format': {'type': 'json_schema', 'name': 'artifact_review', 'schema': schema, 'strict': True}},
        reasoning={'effort': 'low'}, max_output_tokens=4000,
    )
    result = json.loads(response.output_text)
    if type(result['artifacts']) is not bool or type(result['franchise']) is not bool:
        raise ValueError('Invalid group image review')
    return result


def render_checked(render, prompt: str) -> tuple[bytes, str]:
    """Try a replacement once; report an unresolved or unavailable review."""
    for attempt in range(2):
        suffix = (' Keep limbs anatomically plausible: no stray or disconnected hands or arms; '
                  'each visible hand belongs clearly to one person. Use entirely original unbranded clothing and '
                  'spacecraft, with no recognizable franchise uniforms, symbols or ships.' if attempt else '')
        image = render(prompt + suffix)
        try:
            review = review_group_frame(image)
        except Exception as exc:
            logger.warning('Group image quality check failed: %s', type(exc).__name__)
            raise RuntimeError('Group image review unavailable') from None
        if not review['artifacts'] and not review['franchise']:
            return image, 'checked'
        if attempt == 1 and review['franchise']:
            raise RuntimeError('Group image contains franchise imagery')
    return image, 'flagged'
