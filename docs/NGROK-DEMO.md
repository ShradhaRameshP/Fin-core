# Access-restricted temporary demo (Windows + ngrok)

This branch is optional; the main branch and original local stack remain unchanged.
Use only synthetic data. This is not a production or independently hosted deployment.
The machine, Docker Desktop and ngrok agent must remain running while the demo is accessible.
The ngrok free plan has monthly traffic and authentication quotas. Coordinate with at most two reviewers besides yourself.

1. Obtain the assigned HTTPS development domain in the ngrok dashboard. Stop any previous endpoint using the same domain only if it is safe to interrupt.
2. From the cloned repository run the preparation script locally. Supply your Google email and, if known, reviewer Google emails (comma separated). Do not commit or share the generated .env files.
3. Start and check the isolated stack (Windows CMD):

```cmd
docker compose --env-file .env.demo -p fincore-demo -f docker-compose.yml -f docker-compose.ngrok.yml config --quiet
docker compose --env-file .env.demo -p fincore-demo -f docker-compose.yml -f docker-compose.ngrok.yml up -d --build
docker compose --env-file .env.demo -p fincore-demo -f docker-compose.yml -f docker-compose.ngrok.yml ps
curl.exe http://127.0.0.1:8096/ready
```

Open http://127.0.0.1:8096 and check login with the synthetic demo accounts, password and OTP from .env.demo. Keep the file private; do not use real banking credentials. The app has seeded customer and operations accounts; refer to the README for email addresses, replacing the documented default password and OTP with the generated ones.

4. Confirm locally that port 8096 is the only published port of fincore-demo. Start the tunnel **only** with the generated allowlist policy:

```cmd
ngrok http 8096 --traffic-policy-file .env.ngrok-policy.json --inspect=false
```

Verify the actual forwarding hostname matches your configured domain, that unauthenticated visitors are asked to sign in, and that accounts outside the email allowlist are denied. Then verify the permitted user can sign into the sandbox and use a simulated action. Do not share the URL or demo credentials until these checks pass. If your agent does not accept the inspection flag, consult its help; do not remove the traffic policy. Do not enable paid features.

5. Stop ngrok with Ctrl+C. Stop only the isolated demonstration without deleting its persistent synthetic database:

```cmd
docker compose --env-file .env.demo -p fincore-demo -f docker-compose.yml -f docker-compose.ngrok.yml stop
```

No user-specific secrets or email addresses are committed. Runtime and access restrictions need to be verified on your machine. The config has not been end-to-end tested here.
