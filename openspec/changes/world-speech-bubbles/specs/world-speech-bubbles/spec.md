## ADDED Requirements
### Requirement: Actual actor speech feedback
The presentation SHALL show short, time-limited speech above a real visible actor, reusable by customer, employee and player.
#### Scenario: Customer is blocked or asks a question
- **WHEN** actual congestion accumulates or a real customer consultation is pending
- **THEN** the actor bubble displays the appropriate actual feedback, prioritizes the consultation and avoids repeated or conflicting overlays.
### Requirement: Presentation isolation
Speech SHALL NOT alter simulation clocks, inventory, orders, save data or input.
#### Scenario: Actors leave or scene changes
- **WHEN** the customer disappears or the scene changes
- **THEN** stale bubbles are removed and normal interaction remains available.
### Requirement: In-world consultation response
The legacy corner consultation control SHALL be removed while active consultation behavior SHALL remain available through the relevant customer's in-world speech or actor interaction.
#### Scenario: Select a specific question
- **WHEN** the player taps a visible active consultation bubble
- **THEN** only its still-pending request is answered by the existing business rules; the response is shown and the stale bubble disappears.
