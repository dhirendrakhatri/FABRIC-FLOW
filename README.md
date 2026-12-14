# FABRIC-FLOW — open textile inventory building blocks

FABRIC-FLOW is an early-stage open-source project exploring reusable,
privacy-conscious building blocks for textile inventory workflows.

> **Status:** Experimental library, not a production ERP or hosted inventory
> application. This repository currently includes a small, dependency-free
> roll movement ledger. It does not connect to a business database or website.

## Roll movement ledger

The ledger keeps balances by fabric roll ID. It accepts receipts, issues,
positive adjustments and negative adjustments. Quantities use **integer
millimetres** (1 metre = 1,000 millimetres), preventing accumulated
floating-point stock errors in the core ledger.

Requirements: Node.js 20 or newer. There are no runtime dependencies.

```js
import { calculateBalances, millimetresToMetres } from "./src/roll-ledger.mjs";

const balances = calculateBalances([
  { id: "evt-1", rollId: "ROLL-001", type: "receive", millimetres: 120000 },
  { id: "evt-2", rollId: "ROLL-001", type: "issue", millimetres: 12500 }
]);

console.log(millimetresToMetres(balances["ROLL-001"])); // 107.5
```

Run the tests:

```sh
npm test
```

### Design guarantees and limitations

- Event IDs must be unique within the supplied ledger.
- Movement order matters; issues that make stock negative are rejected.
- A new balance object is returned without changing input movements.
- The ledger is **in memory**. It does not persist movements, authorize users,
  handle concurrency, maintain audit signatures, or guarantee transaction
  durability. Applications must supply these controls before production use.
- Example data is fictional. Do not commit real buyer or stock records.

## Contributing

Read [CONTRIBUTING.md](CONTRIBUTING.md). Useful contributions include
reproducible bug reports, improved tests and generic textile stock workflows.
Please only contribute code and data you have permission to publish.

## License and attribution

The repository has an [MIT license](LICENSE). Some existing GitHub Skills
training files and workflows originated from a GitHub Copilot training
template; they are not part of the textile ledger. We retain their source
attribution and license notices. These legacy files should be removed or
separated in a later focused cleanup.

This project is not affiliated with or endorsed by Anthropic, Claude,
ERPNext, Frappe, or GitHub Skills.
