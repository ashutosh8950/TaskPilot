# TaskPilot

TaskPilot is a full-stack project and task management workspace with JWT authentication and admin/member roles. It provides projects, a Kanban task board, search, filters, pagination, comments, labels, activity history, and in-app notifications.

## Features

- Admin/member roles with protected workspace administration
- Projects with descriptions, colors, due dates, and task progress
- Tasks with assignees, priorities, statuses, due dates, labels, search, filters, sorting, and pagination
- Kanban views grouped by To Do, In Progress, and Done
- Task comments and activity history
- In-app assignment, comment, due-soon, and overdue notifications

## Tech stack

The frontend is vanilla HTML, CSS, and JavaScript. The backend uses Node.js 20–24, Express, PostgreSQL, JWT, bcryptjs, Helmet, CORS, and Supertest for integration tests.

## Local setup

Use Node.js >=20 and <25. Create a throwaway Neon/Postgres development branch or a local database; never use a production database for local development or tests.

```bash
npm install
# create .env with the variables below
npm start
```

Open `http://localhost:3000`.

### Environment variables

| Variable | Required | Default | Purpose |
|---|---|---|---|
| `DATABASE_URL` | Yes | — | PostgreSQL connection string for the running app. |
| `JWT_SECRET` | Yes | — | JWT signing secret; at least 32 characters. |
| `NODE_ENV` | No | `development` | Use `production` for production behavior and disable demo seeding. |
| `PORT` | No | `3000` | HTTP port. |
| `DB_POOL_MAX` | No | `5` | Maximum PostgreSQL pool size. |
| `DB_REJECT_UNAUTHORIZED` | No | `true` | PostgreSQL TLS certificate verification in production. |
| `FRONTEND_URL` | No | empty | Comma-separated allowed production CORS origin(s). |
| `ALLOW_REGISTRATION` | No | `true` | Set to `false` to close public registration once the first account exists; an empty database still allows creating the first admin. |
| `TEST_DATABASE_URL` | Tests only | — | Disposable test database URL. It must be localhost or have `test` in the database name. |

## API reference

Workspace endpoints require `Authorization: Bearer <token>` except `GET /api/health`, `POST /api/auth/register`, and `POST /api/auth/login`. The API documentation endpoints are public.

| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/api/auth/register` | Register a user; the first user becomes admin |
| POST | `/api/auth/login` | Sign in |
| GET | `/api/auth/me` | Current user |
| POST | `/api/auth/change-password` | Change password |
| GET | `/api/projects` | List projects |
| POST | `/api/projects` | Admin creates a project |
| GET | `/api/projects/stats` | Per-project total and completed task counts |
| GET | `/api/projects/:id` | Read one project |
| PUT | `/api/projects/:id` | Admin updates a project |
| DELETE | `/api/projects/:id` | Admin deletes a project |
| GET | `/api/dashboard/summary` | Dashboard totals, current-user task counts, and capped overdue tasks |
| GET | `/api/tasks` | List tasks |
| POST | `/api/tasks` | Create a task |
| GET | `/api/tasks/:id` | Read one task |
| PUT | `/api/tasks/:id` | Update a task when allowed by creator, assignee, or admin role |
| PATCH | `/api/tasks/:id/status` | Update task status when allowed by creator, assignee, or admin role |
| DELETE | `/api/tasks/:id` | Delete a task when allowed by creator, assignee, or admin role |
| GET | `/api/tasks/:taskId/comments` | List comments for a task |
| POST | `/api/tasks/:taskId/comments` | Add a comment to a task |
| PUT | `/api/comments/:id` | Edit the current user's comment |
| DELETE | `/api/comments/:id` | Delete the current user's comment or any comment as admin |
| GET | `/api/members` | List workspace members |
| POST | `/api/members` | Admin creates a member or admin account |
| PUT | `/api/members/:id/role` | Admin changes a member role |
| DELETE | `/api/members/:id` | Admin removes a member |
| POST | `/api/members/:id/reset-password` | Admin resets a member password; returns a one-time temporary password |
| GET | `/api/activities` | Recent workspace activity |
| GET | `/api/labels` | List labels |
| POST | `/api/labels` | Admin creates a label |
| DELETE | `/api/labels/:id` | Admin deletes a label |
| PUT | `/api/tasks/:taskId/labels` | Update a task's labels when allowed by creator, assignee, or admin role |
| GET | `/api/admin/export` | Admin-only JSON workspace backup download |
| GET | `/api/notifications?unread=true&page=1&limit=50` | Own notifications, newest first |
| GET | `/api/notifications/unread-count` | Cheap unread count |
| PATCH | `/api/notifications/:id/read` | Mark one own notification read |
| POST | `/api/notifications/read-all` | Mark all own notifications read |
| GET | `/api/health` | Public database health check |

Dragging a task between Kanban columns sends the same `PATCH /api/tasks/:id/status` request as the status control in task details. The server remains the source of truth for authorization.

## API docs

Open the interactive Swagger UI at `/api/docs`; the raw OpenAPI specification is at `/api/openapi.json`. Every response carries an `X-Request-Id` header, which also appears in server logs.

## Testing

Tests use `node:test` and Supertest. They TRUNCATE tables, so `TEST_DATABASE_URL` must point to a disposable database on localhost or to a database whose name contains `test`; never point it at production. Run `npm test` only with that variable configured. CI uses a PostgreSQL service container.

## Deployment on Render

Use the Render Blueprint, which reads `render.yaml`. The service auto-deploys on pushes to `main`; the free instance sleeps when idle. Do not edit `render.yaml` casually because it controls the deployment contract and generated environment settings.

## Security notes

TaskPilot uses Helmet with a Content Security Policy, parameterized SQL, role checks, and escaped UI output. JWTs are stored in `localStorage` and expire after seven days. Changing a password increments the user's token version, invalidating other existing sessions while returning a fresh token for the current session. Keep secrets out of source control and use a separate disposable database for tests.

### Account recovery

Admins can reset member passwords. Keep at least two admin accounts: a locked-out sole admin can only be recovered through the database. A password reset performed by an admin revokes the affected user's existing sessions.

## Uptime tip

For a free Render instance, configure UptimeRobot to request `/api/health` every five minutes so the service is checked regularly and is less likely to remain asleep.

## Screenshots

Placeholder: dashboard screenshot.

Placeholder: task board screenshot.

## Demo accounts (development only)

Demo users are created only when `NODE_ENV` is not `production` and the `users` table is empty. They are intended only for development; do not rely on them in production.
