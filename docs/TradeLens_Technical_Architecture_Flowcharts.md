# TradeLens Technical Architecture Flowcharts

This document describes the current TradeLens authentication-copy architecture. TradeLens is implemented as a local-first Next.js application using React, Server Actions, TypeScript, Drizzle/libSQL and SQLite.

## 1. Complete system architecture

```mermaid
flowchart TB
    User["User / Trader"]
    Browser["Web Browser<br/>localhost:3001"]

    subgraph Client["Client Layer — React"]
        AuthUI["Authentication UI<br/>auth-screen.tsx"]
        WorkspaceUI["Trading Workspace UI<br/>position-workspace.tsx"]
        Forms["Forms and Controls<br/>Position · Review · Groww Import"]
    end

    subgraph Next["Next.js Application Server"]
        Page["Server Component<br/>page.tsx"]
        AuthActions["Authentication Server Actions<br/>auth-actions.ts"]
        TradeActions["Trading Server Actions<br/>actions.ts"]
        Cache["Next.js Cache Revalidation<br/>revalidatePath('/')"]
    end

    subgraph Authentication["Authentication and Session Layer"]
        AuthService["Authentication Service<br/>auth.ts"]
        ValidateCredentials["Validate Input<br/>Username · Name · Password"]
        PasswordHash["Password Security<br/>scrypt + Random Salt"]
        PasswordCompare["Secure Verification<br/>scrypt + timingSafeEqual"]
        SessionGenerator["Session Generator<br/>32-byte Random Token"]
        TokenHash["Session Token Hash<br/>SHA-256"]
        Cookie["HttpOnly Session Cookie<br/>SameSite=Lax · 7 Days"]
        RequireUser["requireUser()<br/>Resolve Current User"]
    end

    subgraph Domain["Domain and Validation Layer"]
        PositionDomain["Position Validation<br/>domain/trades/position.ts"]
        PnLDomain["Realised P&L Calculation<br/>domain/trades/realised-pnl.ts"]
        GrowwParser["Groww Excel Parser<br/>domain/imports/groww-pnl.ts"]
        DuplicateRules["Deterministic Import Rules<br/>Row Hash · Entry Key · Occurrence"]
    end

    subgraph DataAccess["Database Access Layer"]
        PositionRepo["Position Repository<br/>db/positions.ts"]
        ImportRepo["Groww Import Repository<br/>db/groww-import.ts"]
        DBClient["Database Client<br/>db/client.ts"]
        Drizzle["Drizzle ORM + libSQL Client"]
    end

    subgraph Storage["Local SQLite Storage — tradelens.db"]
        Users[("users<br/>identity + password hash")]
        Sessions[("sessions<br/>hashed token + expiry")]
        Accounts[("accounts<br/>Actual + Simulation")]
        Positions[("positions<br/>status + review data")]
        Fills[("fills<br/>entry and exit executions")]
        Instruments[("instruments<br/>stock identity")]
        Imports[("broker_imports<br/>file-level audit")]
        ImportRows[("broker_import_rows<br/>row-level identity")]
    end

    subgraph ExternalInput["External Data Input"]
        GrowwFile["Groww Stocks P&L<br/>.xlsx Workbook"]
        SheetJS["SheetJS XLSX Parser"]
    end

    User --> Browser
    Browser --> AuthUI
    Browser --> WorkspaceUI
    Page -->|"No valid session"| AuthUI
    Page -->|"Valid session"| WorkspaceUI

    AuthUI -->|"Register / Login / Logout"| AuthActions
    AuthActions --> AuthService
    AuthService --> ValidateCredentials
    ValidateCredentials -->|"Registration"| PasswordHash
    PasswordHash --> Users
    ValidateCredentials -->|"Login"| PasswordCompare
    Users --> PasswordCompare
    PasswordCompare -->|"Credentials valid"| SessionGenerator
    PasswordHash -->|"Account created"| SessionGenerator
    SessionGenerator --> TokenHash
    TokenHash --> Sessions
    SessionGenerator --> Cookie
    Cookie --> Browser

    Browser -->|"Cookie sent automatically"| Page
    Page --> AuthService
    AuthService --> RequireUser
    RequireUser --> Sessions
    RequireUser --> Users

    WorkspaceUI --> Forms
    Forms -->|"Server Action call"| TradeActions
    TradeActions --> RequireUser
    TradeActions --> PositionDomain
    PositionDomain --> PnLDomain
    PositionDomain --> PositionRepo

    GrowwFile --> SheetJS
    SheetJS --> GrowwParser
    WorkspaceUI -->|"Upload FormData"| TradeActions
    TradeActions --> GrowwParser
    GrowwParser --> DuplicateRules
    DuplicateRules --> ImportRepo

    PositionRepo --> DBClient
    ImportRepo --> DBClient
    AuthService --> DBClient
    DBClient --> Drizzle

    Drizzle --> Users
    Drizzle --> Sessions
    Drizzle --> Accounts
    Drizzle --> Positions
    Drizzle --> Fills
    Drizzle --> Instruments
    Drizzle --> Imports
    Drizzle --> ImportRows

    Accounts -->|"user_id ownership"| Users
    Positions -->|"account_id"| Accounts
    Fills -->|"account_id"| Accounts
    Fills -->|"instrument_id"| Instruments
    Imports -->|"account_id"| Accounts
    ImportRows -->|"import_id + position_id"| Imports
    ImportRows --> Positions

    PositionRepo --> Cache
    ImportRepo --> Cache
    Cache --> WorkspaceUI
```

## 2. Application opening and session resolution

```mermaid
sequenceDiagram
    actor User
    participant Browser
    participant Page as page.tsx
    participant Auth as auth.ts
    participant DB as SQLite

    User->>Browser: Open localhost:3001
    Browser->>Page: GET /
    Page->>Auth: getCurrentUser()
    Auth->>Browser: Read HttpOnly cookie
    Auth->>DB: Find matching hashed session token

    alt Session is valid
        DB-->>Auth: User identity
        Auth-->>Page: Authenticated user
        Page->>DB: Load user's positions and imports
        Page-->>Browser: Render TradeLens workspace
    else Missing or expired session
        DB-->>Auth: No valid session
        Auth-->>Page: null
        Page-->>Browser: Render login screen
    end
```

## 3. Account registration

```mermaid
sequenceDiagram
    actor User
    participant UI as auth-screen.tsx
    participant Action as registerAction()
    participant Auth as registerUser()
    participant DB as SQLite
    participant Browser

    User->>UI: Enter name, username and password
    UI->>Action: Server Action request
    Action->>Auth: registerUser(input)
    Auth->>Auth: Validate input
    Auth->>Auth: Generate random salt
    Auth->>Auth: Hash password with scrypt
    Auth->>DB: Begin transaction
    Auth->>DB: Insert user
    Auth->>DB: Create Actual account
    Auth->>DB: Create Simulation account
    Auth->>DB: Commit transaction
    Auth->>Auth: Generate random session token
    Auth->>DB: Store SHA-256 token hash
    Auth->>Browser: Set HttpOnly cookie
    Action-->>UI: Registration successful
    UI->>Browser: Reload workspace
```

If any user or account insert fails, the transaction is rolled back so a partially created account is not left in the database.

## 4. Login flow

```mermaid
sequenceDiagram
    actor User
    participant UI as auth-screen.tsx
    participant Action as loginAction()
    participant Auth as loginUser()
    participant DB as SQLite
    participant Browser

    User->>UI: Enter username and password
    UI->>Action: Submit login
    Action->>Auth: loginUser()
    Auth->>DB: Find normalized username
    DB-->>Auth: Stored salt and password hash
    Auth->>Auth: Recalculate scrypt hash
    Auth->>Auth: timingSafeEqual()

    alt Password matches
        Auth->>Auth: Generate 32-byte token
        Auth->>DB: Store SHA-256 token hash
        Auth->>Browser: Set HttpOnly session cookie
        Action-->>UI: Success
    else Password does not match
        Action-->>UI: Generic login error
    end
```

## 5. Saving and editing a position

```mermaid
sequenceDiagram
    actor User
    participant UI as position-workspace.tsx
    participant Action as actions.ts
    participant Auth as requireUser()
    participant Domain as Position Domain
    participant Repo as positions.ts
    participant DB as SQLite

    User->>UI: Submit position
    UI->>Action: savePosition(input)
    Action->>Auth: requireUser()
    Auth-->>Action: Authenticated user ID
    Action->>Domain: Validate position fields
    Domain->>Domain: Convert rupees to integer paise
    Domain->>Domain: Validate dates and status
    Domain->>Domain: Calculate P&L when closed
    Action->>Repo: createPosition(input, userId)
    Repo->>DB: Find user's selected account
    Repo->>DB: Begin transaction
    Repo->>DB: Insert instrument if required
    Repo->>DB: Insert position
    Repo->>DB: Insert entry and exit fills
    Repo->>DB: Commit transaction
    Repo-->>Action: Saved position
    Action-->>UI: Updated record
```

## 6. Groww workbook import

```mermaid
flowchart LR
    Upload["Upload Groww .xlsx"]
    FileChecks["Validate extension<br/>size ≤ 2 MB"]
    Parse["Parse required worksheets"]
    Normalize["Normalize names, dates,<br/>prices and quantities"]
    Reconcile["Reconcile trade-level data<br/>against Groww summaries"]
    Identity["Generate deterministic identities<br/>file hash · row key · entry key"]
    Compare["Compare with current user's<br/>previous imports"]
    Preview{"Preview classification"}
    New["New position"]
    Update["Close matching open position"]
    Skip["Skip exact duplicate"]
    Conflict["Require manual resolution"]
    Direction["Classify ambiguous intraday<br/>Long or Short"]
    Transaction["Single database transaction"]
    Audit["Save import and row audit history"]
    Log["Display in Actual trade log"]

    Upload --> FileChecks --> Parse --> Normalize --> Reconcile --> Identity --> Compare --> Preview
    Preview --> New
    Preview --> Update
    Preview --> Skip
    Preview --> Conflict
    New --> Direction
    Update --> Direction
    Direction --> Transaction
    Skip --> Transaction
    Transaction --> Audit --> Log
```

## 7. Database entity relationships

```mermaid
erDiagram
    USERS ||--o{ SESSIONS : authenticates
    USERS ||--|{ ACCOUNTS : owns
    ACCOUNTS ||--o{ POSITIONS : contains
    ACCOUNTS ||--o{ FILLS : records
    INSTRUMENTS ||--o{ POSITIONS : identifies
    INSTRUMENTS ||--o{ FILLS : identifies
    POSITIONS ||--|{ POSITION_FILLS : links
    FILLS ||--|| POSITION_FILLS : assigned
    ACCOUNTS ||--o{ BROKER_IMPORTS : owns
    BROKER_IMPORTS ||--|{ BROKER_IMPORT_ROWS : contains
    POSITIONS ||--o{ BROKER_IMPORT_ROWS : sourced_by

    USERS {
        text id PK
        text email UK
        text display_name
        text password_hash
        text created_at_utc
    }

    SESSIONS {
        text id PK
        text user_id FK
        text expires_at_utc
        text created_at_utc
    }

    ACCOUNTS {
        text id PK
        text user_id FK
        text kind
        text base_currency
    }

    POSITIONS {
        text id PK
        text account_id FK
        text instrument_id FK
        text direction
        text status
        text review_status
    }

    FILLS {
        text id PK
        text account_id FK
        text instrument_id FK
        text side
        integer quantity
        integer price_paise
    }

    BROKER_IMPORTS {
        text id PK
        text account_id FK
        text file_hash
        text file_name
        text imported_at_utc
    }
```

## 8. Important implementation files

| Area | File |
|---|---|
| Login and registration interface | `apps/web/src/app/auth-screen.tsx` |
| Authentication Server Actions | `apps/web/src/app/auth-actions.ts` |
| Password and session logic | `apps/web/src/auth.ts` |
| Initial session check | `apps/web/src/app/page.tsx` |
| Trading Server Actions | `apps/web/src/app/actions.ts` |
| Main workspace interface | `apps/web/src/app/position-workspace.tsx` |
| Position validation | `apps/web/src/domain/trades/position.ts` |
| Realised P&L calculation | `apps/web/src/domain/trades/realised-pnl.ts` |
| Groww workbook parser | `apps/web/src/domain/imports/groww-pnl.ts` |
| Position persistence and ownership | `apps/web/src/db/positions.ts` |
| Groww import persistence | `apps/web/src/db/groww-import.ts` |
| Database schema | `apps/web/src/db/schema.ts` |
| Database connection | `apps/web/src/db/client.ts` |
| SQLite database | `apps/web/data/tradelens.db` |

## 9. Viva summary

TradeLens is a local-first Next.js monolith. React client components call Next.js Server Actions rather than a separate REST API. Server Actions authenticate the request, execute deterministic domain validation and call user-scoped database repositories. Drizzle and the libSQL client communicate with a local SQLite database. Authentication uses salted scrypt password hashes and hashed session tokens delivered through HttpOnly cookies. All positions, fills and Groww imports are linked to user-owned Actual or Simulation accounts, providing authorization and data isolation.
