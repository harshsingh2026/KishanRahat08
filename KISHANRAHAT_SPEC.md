# KISHANRAHAT_SPEC.md

## PROJECT NAME
KishanRahat

## FOUR MAIN MODULES
1. Farmer
2. Bulk Buyer
3. Retailer / Consumer
4. Logistics

## CORE REQUIREMENTS
- Very simple and clean UI/UX.
- Designed for users with low digital literacy.
- Large square feature cards.
- Large readable text.
- Icons combined with text.
- Mobile responsive.
- Global language selector at the top.
- Changing the selected language must update the entire application.
- Start with English and Hindi.
- Architecture must allow additional Indian languages later.
- Each module has its own registration and login.
- Authentication is mandatory.
- Farmer registration must support voice-based registration.
- The main differentiating feature is an ACTION-DRIVEN MULTILINGUAL AI VOICE ASSISTANT for farmers.
- The voice assistant must eventually perform real application actions rather than only answer questions.
- Voice commands must work in the currently selected language.
- Sensitive actions must require authentication and confirmation.
- Every order must be trackable from creation through delivery.
- Orders should support pickup OTP and delivery OTP.
- Payment status must be trackable.
- Payment architecture must support an escrow-style workflow.
- Escrow/payment state must be connected to order fulfillment and delivery verification.
- Dispute handling must be supported.
- Use payment gateway sandbox/test mode during development.
- Never expose payment credentials or API secrets.
- Keep .env files out of Git.

## FARMER VOICE ASSISTANT
This is the highest-priority feature.

The eventual architecture should support:

Voice Input
→ Speech Recognition
→ Language Understanding
→ Intent Detection
→ Authentication/Permission Check
→ Confirmation when required
→ Application Action/API
→ Database
→ Response
→ Voice Output

Future voice actions include:
- Check crop market price
- Create/list produce
- Check orders
- Track an order
- Check payment status
- Check escrow status
- Check delivery status
- Get relevant farmer information

The assistant must not execute sensitive financial or marketplace actions without authentication and confirmation.

## TECH STACK
- React
- Vite
- Node.js
- Express
- MongoDB Atlas
- Mongoose
- JWT authentication
- Centralized i18n/multilingual architecture
- REST APIs
- Git/GitHub

## DEVELOPMENT RULES
- Build incrementally.
- Keep the architecture modular.
- Keep code beginner-readable.
- Do not add unnecessary technologies.
- Do not build all modules at once.
- Do not create fake AI functionality that pretends to be production-ready.
- Do not create fake payment functionality that pretends to process real money.
- Do not expose secrets.
- Keep .env ignored by Git.
- Test every phase before moving to the next phase.
- Do not create a Git commit unless explicitly instructed.
