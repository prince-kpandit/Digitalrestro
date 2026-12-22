# Payment handling (current launch mode)

## Customer-facing options
- **Cash**: customer pays cash to restaurant staff.
- **Pay at counter**: customer visits the restaurant counter and completes eSewa, Khalti, or another digital payment directly with staff using the restaurant's own terminal/merchant account.

The QR menu does not collect digital payments. Khalti/eSewa initiation and callback endpoints are disabled and return HTTP 410. No payment provider sandbox is required for this launch mode.

## Settlement and safety
- New QR orders remain `unpaid` until an authorized staff workflow records receipt.
- `payment_method` is a customer preference only, not proof that cash or digital funds were received.
- Never mark an order paid based only on a browser request, QR selection, redirect, or customer statement.
- Staff must verify cash physically received or confirm the digital transaction in the merchant's own provider app/terminal before using the authorized cash-confirmation workflow.
- Keep payment-state updates restricted to the existing server-side/staff authorization path.

## Future digital payments
Online payment integration can be re-enabled only after merchant arrangements, credentials, sandbox testing, callback verification, reconciliation, refund handling and tenant-specific settlement design are completed.
