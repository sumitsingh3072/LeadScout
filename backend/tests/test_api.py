from __future__ import annotations

from datetime import datetime, timedelta, timezone

from leadscout import db
from leadscout.services import quota

API = "/api/v1"


# ---------- auth and workspace ----------

def test_needs_a_token(client):
    client.headers.pop("Authorization")
    assert client.get(f"{API}/workspace").status_code == 401
    assert client.get(f"{API}/workspace", headers={"Authorization": "Bearer nope"}).status_code == 401


def test_workspace_is_created_on_first_call(client):
    r = client.get(f"{API}/workspace", params={"include": "user,profile,schedule,sending,digest,usage,counts,connections,lastRun"})
    assert r.status_code == 200, r.text
    w = r.json()
    assert w["user"] == {"name": "Maya Rao", "email": "maya@fleetwise.example", "avatarUrl": None}
    assert w["profile"] is None and w["active"] is True
    assert w["schedule"]["on"] is False and w["digest"] == {"on": True}
    assert w["sending"]["mailbox"] is None and w["sending"]["daily"] == 30
    assert w["usage"]["dailyCap"] == 450 and w["usage"]["leadsToday"] == 0
    assert w["counts"] == {"review": 0, "approved": 0, "skipped": 0, "sentThisWeek": 0}
    assert w["connections"]["slack"]["status"] == "off"
    assert w["lastRun"] is None
    # Without include, only the basics.
    assert set(client.get(f"{API}/workspace").json()) == {"id", "name", "active"}


def test_unknown_include_is_rejected(client):
    r = client.get(f"{API}/workspace", params={"include": "profile,secrets"})
    assert r.status_code == 400 and "secrets" in r.json()["detail"]


def test_profile_dry_run_and_save(client):
    body = {"profile": {"offer": "Route planning", "businessType": "local", "industries": ["Dental"], "regions": ["Pune"]}}
    dry = client.post(f"{API}/workspace", params={"dryRun": "true"}, json=body).json()
    assert dry["estimate"]["matches"] > 0
    assert client.get(f"{API}/workspace", params={"include": "profile"}).json()["profile"] is None  # nothing saved

    saved = client.post(f"{API}/workspace", json={**body, "user": {"name": "Maya R."}}).json()
    assert saved["profile"]["businessType"] == "local" and saved["user"]["name"] == "Maya R."
    assert saved["estimate"] == dry["estimate"]


def test_profile_drops_unknown_sizes_and_signals(ready):
    p = ready.get(f"{API}/workspace", params={"include": "profile"}).json()["profile"]
    assert p["sizes"] == ["11–50"] and p["website"] == "fleetwise.example"
    assert ready.get(f"{API}/workspace").json()["name"] == "Fleetwise"


def test_schedule_and_sending_settings(client):
    r = client.post(f"{API}/workspace", json={"schedule": {"on": True, "at": "07:30", "tz": "Asia/Kolkata"}, "sending": {"daily": 20}})
    assert r.status_code == 200, r.text
    assert r.json()["schedule"] == {"on": True, "every": "weekday", "at": "07:30", "tz": "Asia/Kolkata"}
    assert r.json()["sending"]["daily"] == 20
    assert client.post(f"{API}/workspace", json={"schedule": {"tz": "Mars/Base"}}).status_code == 400
    assert client.post(f"{API}/workspace", json={"schedule": {"at": "25:00"}}).status_code == 422


def test_workspaces_are_separate(ready):
    other = ready.get(f"{API}/workspace", params={"include": "profile"}, headers={"Authorization": "Bearer t-other"}).json()
    assert other["profile"] is None


# ---------- runs ----------

def test_profile_run_drafts_the_profile(client, fake_gemini, fake_web, inline_jobs):
    r = client.post(f"{API}/runs", json={"kind": "profile", "website": "fleetwise.example"})
    assert r.status_code == 202, r.text
    run = client.get(f"{API}/runs/{r.json()['id']}", params={"include": "steps,events,profile"}).json()
    assert run["status"] == "done" and run["progress"] == 1
    assert run["profile"]["offer"].startswith("Route planning") and run["profile"]["status"] == "draft"
    assert all(s["state"] == "done" for s in run["steps"])
    assert any("Drafted" in e["text"] for e in run["events"])
    ws = client.get(f"{API}/workspace", params={"include": "profile,usage"}).json()
    assert ws["profile"]["industries"] == ["Logistics"]
    assert ws["usage"]["leadsToday"] == 1


def test_profile_run_keeps_a_confirmed_profile(ready, fake_gemini, fake_web, inline_jobs):
    ready.post(f"{API}/runs", json={"kind": "profile"})
    assert ready.get(f"{API}/workspace", params={"include": "profile"}).json()["profile"]["offer"] == "Route planning for delivery fleets"


def test_scout_needs_a_profile(client):
    assert client.post(f"{API}/runs", json={"kind": "scout", "limit": 25}).status_code == 400


def test_scout_limit_bounds(ready):
    assert ready.post(f"{API}/runs", json={"kind": "scout", "limit": 10}).status_code == 422
    assert ready.post(f"{API}/runs", json={"kind": "scout", "limit": 300}).status_code == 422


def test_scout_run_end_to_end(ready, fake_gemini, fake_web, inline_jobs):
    r = ready.post(f"{API}/runs", json={"kind": "scout", "limit": 25})
    assert r.status_code == 202, r.text
    assert r.json()["number"] == 1
    run = ready.get(f"{API}/runs/{r.json()['id']}", params={"include": "steps,events,leads", "leadsLimit": 2}).json()
    assert run["status"] == "done"
    assert run["counters"] == {"found": 3, "processed": 3, "strong": 1, "drafted": 1}
    assert run["segments"] == {"Growing": 1, "Established": 2}
    assert len(run["leads"]) == 2 and run["leads"][0]["company"] == "Alpha Logistics"
    assert fake_gemini.calls == 4  # one plan + one per lead

    leads = ready.get(f"{API}/leads", params={"run": "latest", "include": "stats,segments,run"}).json()
    assert leads["segments"] == {"All": 3, "Growing": 1, "Established": 2}
    assert leads["stats"]["review"] == 3 and leads["run"]["number"] == 1
    assert leads["items"][0]["fit"] == 86

    growing = ready.get(f"{API}/leads", params={"run": "latest", "segment": "Growing", "include": "segments"}).json()
    assert [l["company"] for l in growing["items"]] == ["Alpha Logistics"]
    assert growing["segments"]["All"] == 3  # tab counts ignore the segment filter

    detail = ready.get(f"{API}/leads/{leads['items'][0]['id']}").json()
    assert detail["lead"]["email"] == "sales@alpha.example" and detail["lead"]["founded"] == "2019"
    assert {"text": "Uses HubSpot", "source": "Site scripts", "when": "Current"} in detail["signals"]
    assert detail["draft"]["subject"] == "Routes for your new depot"
    weak = next(l for l in leads["items"] if l["fit"] < 70)
    assert ready.get(f"{API}/leads/{weak['id']}").json()["draft"] is None  # no email for weak fits

    runs = ready.get(f"{API}/runs").json()
    assert runs["items"][0]["strong"] == 1 and runs["next"] is None
    assert ready.get(f"{API}/workspace", params={"include": "lastRun"}).json()["lastRun"]["scanned"] == 3


def test_second_run_skips_known_businesses(ready, fake_gemini, fake_web, inline_jobs):
    ready.post(f"{API}/runs", json={"kind": "scout", "limit": 25})
    r = ready.post(f"{API}/runs", json={"kind": "scout", "limit": 25}).json()
    run = ready.get(f"{API}/runs/{r['id']}", params={"include": "events"}).json()
    assert r["number"] == 2 and run["status"] == "done" and run["counters"]["found"] == 0
    assert any("skipped 3 seen before" in e["text"] for e in run["events"])


def test_one_run_at_a_time(ready, inline_jobs, monkeypatch):
    from leadscout.services import jobs

    monkeypatch.setattr(jobs, "send_many", lambda items: None)  # leave the run queued
    assert ready.post(f"{API}/runs", json={"kind": "scout", "limit": 25}).status_code == 202
    assert ready.post(f"{API}/runs", json={"kind": "scout", "limit": 25}).status_code == 409
    assert ready.post(f"{API}/runs", json={"kind": "profile"}).status_code == 202  # other kinds may run


def test_quota_used_up(ready, fake_gemini, fake_web, inline_jobs):
    db.run("insert into app.usage_daily (day, calls) values (%s, 450)", (quota.today(),))
    r = ready.post(f"{API}/runs", json={"kind": "scout", "limit": 25})
    assert r.status_code == 429 and "retryAt" in r.json()


def test_quota_running_out_mid_run_caps_it(ready, fake_gemini, fake_web, inline_jobs):
    db.run("insert into app.usage_daily (day, calls) values (%s, 448)", (quota.today(),))  # plan + 1 lead left
    r = ready.post(f"{API}/runs", json={"kind": "scout", "limit": 25}).json()
    run = ready.get(f"{API}/runs/{r['id']}", params={"include": "events"}).json()
    assert run["status"] == "capped"
    assert run["counters"]["processed"] == 1
    assert any("quota ran out" in e["text"] for e in run["events"])
    assert len(ready.get(f"{API}/leads", params={"run": r["id"]}).json()["items"]) == 1


def test_planning_error_fails_the_run(ready, fake_gemini, fake_web, inline_jobs, monkeypatch):
    from leadscout.services import gemini

    def broken(*a, **k):
        raise ValueError("API key not valid")

    monkeypatch.setattr(gemini, "_ask", broken)
    r = ready.post(f"{API}/runs", json={"kind": "scout", "limit": 25}).json()
    run = ready.get(f"{API}/runs/{r['id']}").json()
    assert run["status"] == "failed" and "API key not valid" in run["error"]
    assert ready.post(f"{API}/runs", json={"kind": "scout", "limit": 25}).status_code == 202  # not blocked


def test_rate_limit_puts_the_job_back(ready, fake_gemini, fake_web, monkeypatch):
    from leadscout.services import jobs
    from leadscout.worker import handler

    sent = []
    monkeypatch.setattr(jobs, "send_many", lambda items: sent.extend(items))
    run_id = ready.post(f"{API}/runs", json={"kind": "scout", "limit": 25}).json()["id"]
    fake_gemini.rate_limit_next = True
    changed = []
    monkeypatch.setattr(handler, "_sqs", lambda: type("S", (), {"change_message_visibility": lambda self, **kw: changed.append(kw)})())
    event = {"Records": [{"messageId": "m1", "receiptHandle": "h1", "body": '{"kind": "plan", "runId": "%s"}' % run_id}]}
    assert handler.handler(event) == {"batchItemFailures": [{"itemIdentifier": "m1"}]}
    assert changed[0]["VisibilityTimeout"] == 60
    assert db.one("select status from app.runs where id = %s", (run_id,))["status"] == "queued"
    assert handler.handler(event) == {"batchItemFailures": []}  # retried: plans, queues research
    assert len(sent) == 4  # plan + 3 research


def test_deactivate_and_reactivate(ready, fake_gemini, fake_web, inline_jobs):
    wid = ready.get(f"{API}/workspace").json()["id"]
    db.run("insert into app.integrations (workspace_id, provider, label, token_enc) values (%s, 'gmail', 'maya@fleetwise.example', 'x')", (wid,))
    r = ready.post(f"{API}/workspace", json={"active": False})
    assert r.json()["active"] is False
    assert db.one("select count(*) n from app.integrations where workspace_id = %s", (wid,))["n"] == 0
    assert ready.post(f"{API}/runs", json={"kind": "scout", "limit": 25}).status_code == 403
    assert ready.post(f"{API}/workspace", json={"digest": {"on": False}}).status_code == 403
    assert ready.get(f"{API}/workspace", params={"include": "profile"}).json()["profile"]["offer"]  # data kept
    assert ready.post(f"{API}/workspace", json={"active": True}).json()["active"] is True
    assert ready.post(f"{API}/runs", json={"kind": "scout", "limit": 25}).status_code == 202


# ---------- leads ----------

def _scouted(ready):
    ready.post(f"{API}/runs", json={"kind": "scout", "limit": 25})
    return ready.get(f"{API}/leads", params={"run": "latest"}).json()["items"]


def test_approve_skip_and_counts(ready, fake_gemini, fake_web, inline_jobs):
    items = _scouted(ready)
    strong, weak = items[0], items[1]
    r = ready.post(f"{API}/leads", json={"ids": [strong["id"]], "status": "approved"}).json()
    assert r["items"][0]["status"] == "approved" and r["items"][0]["sendAt"]
    assert r["counts"]["approved"] == 1 and r["counts"]["review"] == 2
    r = ready.post(f"{API}/leads", json={"ids": [weak["id"]], "status": "approved"}).json()
    assert r["items"][0]["sendAt"] is None  # no draft, nothing to send
    r = ready.post(f"{API}/leads", json={"ids": [items[2]["id"]], "status": "skipped"}).json()
    assert r["counts"] == {"review": 0, "approved": 2, "skipped": 1, "sentThisWeek": 0}
    assert len(ready.get(f"{API}/leads", params={"status": "approved"}).json()["items"]) == 2


def test_edit_and_rewrite_draft(ready, fake_gemini, fake_web, inline_jobs):
    lead = _scouted(ready)[0]
    r = ready.post(f"{API}/leads", json={"ids": [lead["id"]], "draft": {"body": "My own words."}}).json()
    assert r["items"][0]["draft"] == {"subject": "Routes for your new depot", "body": "My own words."}
    r = ready.post(f"{API}/leads", json={"ids": [lead["id"]], "draft": {"rewrite": "shorter"}}).json()
    assert r["items"][0]["draft"] == {"subject": "Routes, quickly", "body": "Short version."}


def test_lead_update_validation(ready, fake_gemini, fake_web, inline_jobs):
    items = _scouted(ready)
    assert ready.post(f"{API}/leads", json={"ids": [items[0]["id"]]}).status_code == 422
    assert ready.post(f"{API}/leads", json={"ids": [i["id"] for i in items], "draft": {"body": "x"}}).status_code == 422
    assert ready.post(f"{API}/leads", json={"ids": ["00000000-0000-0000-0000-00000000dead"], "status": "skipped"}).status_code == 404
    # Another user's leads are not found.
    other = ready.post(f"{API}/leads", json={"ids": [items[0]["id"]], "status": "skipped"}, headers={"Authorization": "Bearer t-other"})
    assert other.status_code == 404


def test_search_and_export(ready, fake_gemini, fake_web, inline_jobs):
    _scouted(ready)
    assert [l["company"] for l in ready.get(f"{API}/leads", params={"q": "gamma"}).json()["items"]] == ["Gamma Movers"]
    assert len(ready.get(f"{API}/leads", params={"minFit": 70}).json()["items"]) == 1
    page = ready.get(f"{API}/leads", params={"limit": 2, "sort": "company"}).json()
    assert page["next"] == "2" and len(ready.get(f"{API}/leads", params={"limit": 2, "cursor": page["next"]}).json()["items"]) == 1
    x = ready.get(f"{API}/leads", params={"run": "latest", "format": "xlsx"})
    assert x.status_code == 200 and x.content[:2] == b"PK"
    assert 'filename="leads-run-1.xlsx"' in x.headers["content-disposition"]


# ---------- integrations ----------

def test_webhook_integrations(ready, monkeypatch):
    from leadscout.services import notify

    posted = []
    monkeypatch.setattr(notify, "post_json", lambda url, payload: posted.append((url, payload)))
    bad = ready.post(f"{API}/integrations/slack", json={"url": "https://example.com/hook"})
    assert bad.status_code == 400 and "hooks.slack.com" in bad.json()["detail"]
    ok = ready.post(f"{API}/integrations/slack", json={"url": "https://hooks.slack.com/services/T/B/x"}).json()
    assert ok["status"] == "connected" and posted
    assert ready.get(f"{API}/workspace", params={"include": "connections"}).json()["connections"]["slack"]["status"] == "connected"
    assert ready.post(f"{API}/integrations/slack", json={"active": False}).json() == {"status": "off"}
    assert ready.post(f"{API}/integrations/hubspot", json={}).status_code == 422  # CRMs come later
    assert ready.post(f"{API}/integrations/n8n", json={"url": "http://127.0.0.1:5678/hook"}).status_code == 400


def test_mailbox_oauth_flow(ready, monkeypatch):
    from leadscout.services import mail

    import dataclasses

    from leadscout import config

    s = dataclasses.replace(config.settings(), google_client_id="cid", google_client_secret="sec")
    monkeypatch.setattr(mail, "settings", lambda: s)
    url = ready.post(f"{API}/integrations/gmail", json={}).json()["authorizeUrl"]
    assert url.startswith("https://accounts.google.com/") and "gmail.send" in url and "access_type=offline" in url
    state = url.split("state=")[1].split("&")[0]
    from urllib.parse import unquote

    monkeypatch.setattr(mail, "exchange_code", lambda provider, code: ("refresh-1", "maya@fleetwise.example"))
    r = ready.get(f"{API}/integrations/gmail/callback", params={"code": "abc", "state": unquote(state)}, follow_redirects=False)
    assert r.status_code == 302 and r.headers["location"].endswith("?mailbox=connected#account")
    sending = ready.get(f"{API}/workspace", params={"include": "sending"}).json()["sending"]
    assert sending["mailbox"] == "gmail" and sending["from"] == "maya@fleetwise.example"
    forged = ready.get(f"{API}/integrations/gmail/callback", params={"code": "abc", "state": "nope.nope"}, follow_redirects=False)
    assert forged.headers["location"].endswith("?mailbox=cancelled#account")


# ---------- sending ----------

def test_outbox_sends_due_and_honours_opt_out(ready, fake_gemini, fake_web, inline_jobs, monkeypatch):
    from leadscout.services import mail
    from leadscout.services.security import encrypt
    from leadscout.worker import outbox

    wid = ready.get(f"{API}/workspace").json()["id"]
    db.run("insert into app.integrations (workspace_id, provider, label, token_enc) values (%s, 'gmail', 'maya@fleetwise.example', %s)",
           (wid, encrypt("refresh-1")))
    sent = []
    monkeypatch.setattr(mail, "send", lambda provider, token, **kw: sent.append((provider, token, kw)))
    lead = _scouted(ready)[0]
    digest = sent.pop(0)  # the run's digest goes to the owner from their own mailbox
    assert digest[2]["to"] == "maya@fleetwise.example" and "1 strong fits" in digest[2]["subject"]
    ready.post(f"{API}/leads", json={"ids": [lead["id"]], "status": "approved"})
    db.run("update app.leads set send_at = now() - interval '1 minute' where id = %s", (lead["id"],))
    outbox.tick()
    assert sent[0][0] == "gmail" and sent[0][1] == "refresh-1" and sent[0][2]["to"] == "sales@alpha.example"
    unsubscribe = sent[0][2]["unsubscribe_url"]
    assert db.one("select status from app.leads where id = %s", (lead["id"],))["status"] == "sent"
    assert ready.get(f"{API}/workspace", params={"include": "counts"}).json()["counts"]["sentThisWeek"] == 1

    # The recipient opts out through the link; a later email to them is skipped.
    path = unsubscribe.replace("http://api.test", "")
    assert "Stop these emails" in ready.get(path).text
    assert "opted out" in ready.post(path).text
    db.run("update app.leads set status = 'approved', sent_at = null, send_at = now() where id = %s", (lead["id"],))
    outbox.tick()
    assert len(sent) == 1
    assert db.one("select status from app.leads where id = %s", (lead["id"],))["status"] == "skipped"


def test_send_slots_spread_and_respect_daily_limit(ready, fake_gemini, fake_web, inline_jobs):
    from leadscout.store import SEND_GAP

    ready.post(f"{API}/workspace", json={"sending": {"daily": 5}})
    items = _scouted(ready)
    ids = [i["id"] for i in items]
    db.run("update app.leads set subject = 's', body = 'b' where id = any(%s::uuid[])", (ids,))
    out = ready.post(f"{API}/leads", json={"ids": ids, "status": "approved"}).json()["items"]
    times = sorted(datetime.fromisoformat(i["sendAt"]) for i in out)
    assert all(b - a >= SEND_GAP for a, b in zip(times, times[1:]))
    assert times[0] >= datetime.now(timezone.utc) - timedelta(minutes=1)


def test_outbox_wakes_for_the_next_email(ready, fake_gemini, fake_web, inline_jobs, monkeypatch):
    from leadscout.services import jobs, mail, scheduler
    from leadscout.services.security import encrypt
    from leadscout.worker import outbox

    woken, sent = [], []
    monkeypatch.setattr(scheduler, "wake_outbox", woken.append)
    monkeypatch.setattr(mail, "send", lambda provider, token, **kw: sent.append(kw))
    lead = _scouted(ready)[0]
    ready.post(f"{API}/leads", json={"ids": [lead["id"]], "status": "approved"})
    assert woken == []  # nothing can be sent without a mailbox, so the database may sleep

    wid = ready.get(f"{API}/workspace").json()["id"]
    db.run("insert into app.integrations (workspace_id, provider, label, token_enc) values (%s, 'gmail', 'maya@fleetwise.example', %s)", (wid, encrypt("r")))
    outbox.after_change(wid)
    due = db.one("select send_at from app.leads where id = %s", (lead["id"],))["send_at"]
    assert woken == [due]

    db.run("update app.leads set send_at = now() - interval '1 minute' where id = %s", (lead["id"],))
    outbox.daily()
    assert len(sent) == 1 and woken == [due]  # sent, and nothing left to wake up for

    queued = []
    monkeypatch.setattr(jobs, "send_many", queued.extend)
    db.run("insert into app.integrations (workspace_id, provider, config) values (%s, 'n8n', '{\"url\": \"https://n8n.example\"}')", (wid,))
    outbox.after_change(wid)
    assert queued == [{"kind": "outbox"}]


def test_health(client):
    assert client.get(f"{API}/health").json() == {"ok": True, "commit": "local"}
