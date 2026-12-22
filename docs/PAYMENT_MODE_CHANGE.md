# Payment mode change — cash and counter only

Implemented in this release: customer checkout now offers Cash and Pay at counter. Pay at counter instructs customers to visit staff for eSewa or any other digital payment. Online Khalti/eSewa initiation and callbacks return HTTP 410. A database migration stores the preference as `cash` or `counter`; it does not settle the order.

Deployment action: apply `supabase/migrations/0013_cash_and_counter_payments.sql` before deploying the application. Verify staff cash-confirmation permissions in staging. Do not apply a manual SQL update to mark orders paid.
