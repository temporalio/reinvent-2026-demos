import io
import json
import sys
from types import SimpleNamespace

from PIL import Image

from holodeck.photobooth.analysis import analyze_openai


def test_analysis_returns_each_detected_face(monkeypatch):
    result = {
        'framing': 'head_shoulders', 'face_count': 2,
        'primary_face_bbox': {'x0': .1, 'y0': .2, 'x1': .3, 'y1': .5},
        'face_bboxes': [
            {'x0': .1, 'y0': .2, 'x1': .3, 'y1': .5},
            {'x0': .6, 'y0': .2, 'x1': .8, 'y1': .5},
        ],
        'face_directions': ['toward', 'away'],
        'subject_bbox': {'x0': 0, 'y0': 0, 'x1': 1, 'y1': 1},
        'usable': True, 'reason': '', 'appearance': '',
    }
    client = SimpleNamespace(responses=SimpleNamespace(create=lambda **_: SimpleNamespace(output_text=json.dumps(result))))
    monkeypatch.setitem(sys.modules, 'openai', SimpleNamespace(OpenAI=lambda **_: client))
    buf = io.BytesIO()
    Image.new('RGB', (100, 100), 'white').save(buf, 'JPEG')
    analysis = analyze_openai(buf.getvalue())
    assert analysis.face_bboxes == [[.1, .2, .3, .5], [.6, .2, .8, .5]]
    assert analysis.face_directions == ['toward', 'away']


def test_group_scenes_keep_every_person_and_vary_the_lead():
    from holodeck.photobooth.scenes import BY_ID, group_scene_ids, scene_prompt
    scenes = group_scene_ids('capture-123')
    assert len(scenes) == len(set(scenes)) == 4
    for index, scene_id in enumerate(scenes):
        prompt = scene_prompt(BY_ID[scene_id], face_count=3, capture_key='capture-123', frame_index=index)
        assert 'all 3 selected people' in prompt.lower()
        assert 'equally prominent' in prompt.lower() if index == 0 else 'front and center' in prompt.lower()
    assert scenes == group_scene_ids('capture-123')


def test_group_selection_is_persisted_with_group_scenes(tmp_path):
    from holodeck.photobooth.spool import Spool
    from holodeck.photobooth.workflows import PhotoBoothInput
    spool = Spool(tmp_path / 'spool.sqlite')
    inp = PhotoBoothInput('group-test', '1', 'capture.jpg', '', selected_people=3)
    reserved = spool.add('workflow-group', inp)
    assert reserved.selected_people == 3
    assert len(reserved.scene_ids) == 4
    assert spool.get(inp.session_id).input == reserved


async def test_group_request_records_people_and_rejects_excess(tmp_path, monkeypatch):
    import base64
    from dataclasses import replace
    from unittest.mock import AsyncMock
    from pydantic import ValidationError
    import pytest
    from holodeck.photobooth import api
    from holodeck.photobooth.spool import Spool

    spool = Spool(tmp_path / 'spool.sqlite')
    monkeypatch.setattr(api, 'spool', spool)
    monkeypatch.setattr(api, 'settings', replace(api.settings, data_dir=tmp_path))
    monkeypatch.setattr(api, 'start_workflow', AsyncMock(return_value='exact-run'))
    monkeypatch.setattr(api, 'resolve_provider_name', lambda: 'mock')
    monkeypatch.setattr(api, 'resolve_analysis_provider', lambda: 'heuristic')
    buf = io.BytesIO()
    Image.new('RGB', (32, 32)).save(buf, 'JPEG')
    image = base64.b64encode(buf.getvalue()).decode()
    result = await api.start_session(api.StartRequest(image=image, wait_for_email=True, selected_people=3), '1')
    inp = spool.get(result['session_id']).input
    assert inp.selected_people == 3
    assert all(scene.startswith('group_') for scene in inp.scene_ids)
    with pytest.raises(ValidationError):
        api.StartRequest(image=image, selected_people=65)


def test_offline_group_renderer_preserves_the_whole_reference():
    from holodeck.photobooth.analysis import PhotoAnalysis
    from holodeck.photobooth.providers import MockImageProvider
    from holodeck.photobooth.scenes import BY_ID
    image = Image.new('RGB', (200, 100), 'red')
    image.paste('blue', (100, 0, 200, 100))
    buf = io.BytesIO()
    image.save(buf, 'PNG')
    out = Image.open(io.BytesIO(MockImageProvider().render_scene(buf.getvalue(), BY_ID['group_band'], '', PhotoAnalysis(face_count=2))))
    colors = out.convert('RGB').getdata()
    assert any(r > 200 and g < 40 and b < 40 for r, g, b in colors)
    assert any(b > 200 and r < 40 and g < 40 for r, g, b in colors)


async def test_group_analysis_allows_time_for_crowded_photo(monkeypatch):
    import base64
    import asyncio
    from holodeck.photobooth import api
    from holodeck.photobooth.analysis import PhotoAnalysis
    calls = []
    async def fake_wait(coro, timeout):
        calls.append(timeout)
        return await coro
    monkeypatch.setattr(asyncio, 'wait_for', fake_wait)
    monkeypatch.setattr(api, 'analyze', lambda *args: PhotoAnalysis())
    buf = io.BytesIO(); Image.new('RGB', (32, 32)).save(buf, 'JPEG')
    result = await api.analyze_now(api.AnalyzeRequest(image=base64.b64encode(buf.getvalue()).decode()))
    assert result['checked'] is True
    assert calls[0] >= 35


def test_karaoke_group_performs_on_stage():
    from holodeck.photobooth.scenes import BY_ID, scene_prompt
    prompt = scene_prompt(BY_ID["group_karaoke"], face_count=3).lower()
    assert "stage" in prompt
    assert "no table" in prompt


def test_group_quality_retries_flagged_frame(monkeypatch):
    from holodeck.photobooth import quality
    checks = iter([{'artifacts': True, 'franchise': False}, {'artifacts': False, 'franchise': False}])
    monkeypatch.setattr(quality, 'review_group_frame', lambda image: next(checks))
    prompts = []
    def render(prompt):
        prompts.append(prompt)
        return str(len(prompts)).encode()
    image, status = quality.render_checked(render, 'original prompt')
    assert image == b'2'
    assert status == 'checked'
    assert len(prompts) == 2
    assert 'stray' in prompts[1].lower()


def test_group_quality_reports_failed_or_unavailable_check(monkeypatch):
    from holodeck.photobooth import quality
    monkeypatch.setattr(quality, 'review_group_frame', lambda image: {'artifacts': True, 'franchise': False})
    image, status = quality.render_checked(lambda prompt: b'image', 'prompt')
    assert status == 'flagged'
    def unavailable(image):
        raise TimeoutError()
    import pytest
    monkeypatch.setattr(quality, 'review_group_frame', unavailable)
    with pytest.raises(RuntimeError, match='review unavailable'):
        quality.render_checked(lambda prompt: b'image', 'prompt')


def test_group_prompts_use_original_unbranded_scifi():
    from holodeck.photobooth.scenes import BY_ID, GROUP_SCENE_IDS, scene_prompt
    for scene_id in GROUP_SCENE_IDS:
        prompt = scene_prompt(BY_ID[scene_id], face_count=4).lower()
        assert 'original' in prompt
        assert 'no logos' in prompt
        assert 'star trek' in prompt


def test_group_review_retries_franchise_imagery_and_never_delivers_it(monkeypatch):
    import pytest
    from holodeck.photobooth import quality
    monkeypatch.setattr(quality, 'review_group_frame', lambda image: {'artifacts': False, 'franchise': True})
    calls = []
    def render(prompt):
        calls.append(prompt)
        return b'image'
    with pytest.raises(RuntimeError, match='franchise'):
        quality.render_checked(render, 'prompt')
    assert len(calls) == 2


def test_group_review_does_not_deliver_when_franchise_check_fails(monkeypatch):
    import pytest
    from holodeck.photobooth import quality
    def unavailable(image):
        raise TimeoutError()
    monkeypatch.setattr(quality, 'review_group_frame', unavailable)
    with pytest.raises(RuntimeError, match='review unavailable'):
        quality.render_checked(lambda prompt: b'image', 'prompt')
