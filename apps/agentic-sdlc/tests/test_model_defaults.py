"""The console must submit models the configured deployment actually offers."""
from agentic_sdlc.agents.registry import available_role_models
from agentic_sdlc.models import ModelChoice, RoleModels


def test_openai_only_deployment_replaces_anthropic_defaults_without_provider_keys(monkeypatch):
    monkeypatch.setenv('ENABLED_PROVIDERS', 'openai')
    monkeypatch.setenv('AGENT_MODELS_OPENAI', 'available-model,smaller-model')
    monkeypatch.delenv('OPENAI_API_KEY', raising=False)
    defaults = RoleModels()
    selected = available_role_models(defaults)
    assert all(choice.provider == 'openai' and choice.model == 'available-model' for _, choice in selected)
    assert defaults.planner.provider == 'anthropic'


def test_valid_choices_are_preserved_and_invalid_saved_models_use_same_provider(monkeypatch):
    monkeypatch.setenv('ENABLED_PROVIDERS', 'openai,anthropic')
    monkeypatch.setenv('AGENT_MODELS_OPENAI', 'primary,small')
    monkeypatch.setenv('AGENT_MODELS_ANTHROPIC', 'claude-current')
    selected = available_role_models(RoleModels(
        planner=ModelChoice(provider='anthropic',model='retired'),
        coder=ModelChoice(provider='openai',model='small'),
        reviewer=ModelChoice(provider='openai',model='primary')))
    assert selected.planner == ModelChoice(provider='anthropic',model='claude-current')
    assert selected.coder.model == 'small'
    assert selected.reviewer.model == 'primary'


def test_no_advertised_models_does_not_invent_a_provider(monkeypatch):
    monkeypatch.setenv('ENABLED_PROVIDERS', '')
    models = RoleModels()
    assert available_role_models(models) == models


async def test_fresh_console_config_and_saved_settings_only_advertise_available_models(monkeypatch):
    from types import SimpleNamespace
    from agentic_sdlc.web import app as web
    from agentic_sdlc.web.webhooks import RunSettings
    monkeypatch.setenv('ENABLED_PROVIDERS', 'openai')
    monkeypatch.setenv('AGENT_MODELS_OPENAI', 'available-model')
    monkeypatch.setattr(web.state, 'temporal', SimpleNamespace(namespace='test'), raising=False)
    config = await web.get_config(SimpleNamespace(lease=None))
    assert all(choice['provider'] == 'openai' and choice['model'] == 'available-model'
               for choice in config['settings']['models'].values())

    class Redis:
        async def get(self, _key):
            return RunSettings(autonomy='supervised').model_dump_json()

    monkeypatch.setattr(web.state, 'redis', Redis(), raising=False)
    settings = await web._settings_for('test-slot')
    assert settings.autonomy == 'supervised'
    assert all(choice.model == 'available-model' for _, choice in settings.models)
