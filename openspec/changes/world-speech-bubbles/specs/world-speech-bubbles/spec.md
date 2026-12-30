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
