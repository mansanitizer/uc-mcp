# Browser State Machine and REST API Logic (`uc_server.ts`)

The `uc_server.ts` file wraps a Selenium browser automation flow into a state machine that is exposed via a REST API using Express. This design allows external agents (like an MCP server or a chat agent) to trigger distinct steps of the browser flow, wait for them to visually execute, and query the current state.

## 1. Browser State Machine Logic

The state machine uses a TypeScript type to lock the session into distinct phases. All actions validate the state before executing, ensuring steps run in the correct sequence.

```typescript
// ─── State Machine ───────────────────────────────────────────────────────────
type SessionState =
    | 'idle'
    | 'started'
    | 'service_added'
    | 'slots_loaded'
    | 'slot_selected'
    | 'payment_page'
    | 'payment_sent'
    | 'done'
    | 'error';

let driver: any = null;
let state: SessionState = 'idle';
let lastScreenshot: string | null = null;
let lastError: string | null = null;
let cachedSlots: { text: string; index: number }[] = [];
let cachedAmount = '';
```

At the end of every successful browser action, the `state` variable is updated. If an error occurs, the catch block sets the state to `'error'` and captures a screenshot.

## 2. Exposing to REST API Logic

The REST API is built with Express to expose the state machine's transitions and queries. Each route corresponds to either a query (`GET`) or a state transition (`POST`).

### Status and Screenshots Queries

These endpoints don't change the state but return current progress or visual debugging information.

```typescript
// ── GET /status ──────────────────────────────────────────────────────────────
app.get('/status', async (_req: express.Request, res: express.Response) => {
    res.json({
        success: true,
        state,
        hasDriver: !!driver,
        lastError,
        cachedSlots: cachedSlots.length > 0 ? cachedSlots : undefined,
        cachedAmount: cachedAmount || undefined,
    });
});

// ── GET /screenshot ──────────────────────────────────────────────────────────
app.get('/screenshot', async (_req: express.Request, res: express.Response) => {
    if (!driver) return res.json(err('No active session'));
    try {
        const img = await screenshot('api_screenshot');
        res.json(ok({ screenshot: img }));
    } catch (e: any) {
        res.json(err(e.message));
    }
});
```

### State Transitions (POST actions)

Transitions enforce that the user is in the correct state before proceeding. 

For instance, `POST /add-service` requires the machine to be in the `'started'` state:

```typescript
// ── POST /add-service ────────────────────────────────────────────────────────
app.post('/add-service', async (req: express.Request, res: express.Response) => {
    // 1. Guard check for state
    if (state !== 'started') return res.json(err(`Invalid state: ${state}. Need 'started'.`));

    try {
        // ... (browser automation to click add service and go to cart) ...

        // 2. Transition state on success
        state = 'service_added';
        res.json(ok({
            message: `Service added (1 hour), on checkout page`,
        }));
    } catch (e: any) {
        // 3. Handle errors and map to error state
        state = 'error';
        const img = await screenshot('error_add_service');
        res.json(err(`add-service failed: ${e.message}`, img));
    }
});
```

Similarly, `POST /pay` requires the state to be `'slot_selected'` or `'payment_page'`:

```typescript
// ── POST /pay ────────────────────────────────────────────────────────────────
app.post('/pay', async (req: express.Request, res: express.Response) => {
    if (state !== 'slot_selected' && state !== 'payment_page') {
        return res.json(err(`Invalid state: ${state}. Need 'slot_selected' or 'payment_page'.`));
    }

    try {
        // ... (browser automation to enter VPA and proceed) ...
        
        state = 'payment_sent';
        res.json(ok({
            message: '✅ UPI collect request sent!',
        }));
    } catch (e: any) {
        state = 'error';
        res.json(err(`pay failed: ${e.message}`));
    }
});
```
