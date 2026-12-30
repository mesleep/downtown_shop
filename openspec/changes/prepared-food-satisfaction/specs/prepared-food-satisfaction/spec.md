## ADDED Requirements
### Requirement: Staffed prepared food service
The prototype SHALL model a bounded order queue, exclusive staffed preparation, ingredient consumption, pickup settlement and cancellation.
#### Scenario: Excessive waiting
- **WHEN** no employee can cook before a customer's patience expires
- **THEN** the order is abandoned, no sale is booked and any ingredients already consumed are recorded as waste.
### Requirement: Finite dining seats
The prototype SHALL model exclusive seating, timed dining and seat release for customers who opt to dine in.
#### Scenario: All seats occupied
- **WHEN** a customer with collected food requests a seat and none is available
- **THEN** the customer waits or leaves according to configured patience, without causing another sale or sharing an occupied seat.
### Requirement: Explainable satisfaction
The prototype SHALL record one bounded satisfaction result per departing customer and display a rolling store score, sample size and reasons.
#### Scenario: Compare staffing and seating
- **WHEN** the same demand sequence is run with different staffing or seats
- **THEN** performance and satisfaction reflect actual simulation outcomes, not hardcoded bonuses.
