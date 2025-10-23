(define-constant ERR-NOT-AUTHORIZED u100)
(define-constant ERR-INVALID-PROGRAM u101)
(define-constant ERR-INVALID-ACTIVITY u102)
(define-constant ERR-INVALID-HASH u103)
(define-constant ERR-ALREADY-LOGGED u104)
(define-constant ERR-PROGRAM-INACTIVE u105)
(define-constant ERR-INVALID-TIMESTAMP u106)
(define-constant ERR-AUTHORITY-NOT-VERIFIED u107)
(define-constant ERR-INVALID-PARTICIPANT u108)
(define-constant ERR-LOG-LIMIT-EXCEEDED u109)
(define-constant ERR-INVALID-METADATA u110)

(define-data-var next-log-id uint u0)
(define-data-var max-logs-per-program uint u1000)
(define-data-var authority-contract (optional principal) none)
(define-data-var log-fee uint u500)

(define-map programs
  uint
  { status: bool, organizer: principal }
)

(define-map activity-logs
  uint
  {
    program-id: uint,
    activity-hash: (buff 32),
    description: (string-utf8 200),
    participant: principal,
    timestamp: uint,
    metadata: (string-utf8 100),
    log-type: (string-utf8 50)
  }
)

(define-map logs-by-program
  uint
  { log-count: uint }
)

(define-read-only (get-log (log-id uint))
  (map-get? activity-logs log-id)
)

(define-read-only (get-program-logs (program-id uint))
  (map-get? logs-by-program program-id)
)

(define-read-only (get-log-count (program-id uint))
  (ok (default-to u0 (get log-count (map-get? logs-by-program program-id))))
)

(define-private (validate-program (program-id uint))
  (let ((program (map-get? programs program-id)))
    (if (is-some program)
        (if (get status (unwrap! program (err ERR-INVALID-PROGRAM)))
            (ok true)
            (err ERR-PROGRAM-INACTIVE))
        (err ERR-INVALID-PROGRAM))))

(define-private (validate-activity-hash (hash (buff 32)))
  (if (> (len hash) u0)
      (ok true)
      (err ERR-INVALID-HASH)))

(define-private (validate-description (desc (string-utf8 200)))
  (if (and (> (len desc) u0) (<= (len desc) u200))
      (ok true)
      (err ERR-INVALID-ACTIVITY)))

(define-private (validate-timestamp (ts uint))
  (if (>= ts block-height)
      (ok true)
      (err ERR-INVALID-TIMESTAMP)))

(define-private (validate-participant (participant principal))
  (if (not (is-eq participant 'SP000000000000000000002Q6VF78))
      (ok true)
      (err ERR-INVALID-PARTICIPANT)))

(define-private (validate-metadata (meta (string-utf8 100)))
  (if (<= (len meta) u100)
      (ok true)
      (err ERR-INVALID-METADATA)))

(define-private (validate-log-type (log-type (string-utf8 50)))
  (if (or (is-eq log-type u"workshop") (is-eq log-type u"event") (is-eq log-type u"travel") (is-eq log-type u"milestone"))
      (ok true)
      (err ERR-INVALID-ACTIVITY)))

(define-public (set-authority-contract (contract-principal principal))
  (begin
    (asserts! (not (is-eq contract-principal 'SP000000000000000000002Q6VF78)) (err ERR-NOT-AUTHORIZED))
    (asserts! (is-none (var-get authority-contract)) (err ERR-AUTHORITY-NOT-VERIFIED))
    (var-set authority-contract (some contract-principal))
    (ok true)))

(define-public (set-log-fee (new-fee uint))
  (begin
    (asserts! (is-some (var-get authority-contract)) (err ERR-AUTHORITY-NOT-VERIFIED))
    (var-set log-fee new-fee)
    (ok true)))

(define-public (set-max-logs (new-max uint))
  (begin
    (asserts! (> new-max u0) (err ERR-LOG-LIMIT-EXCEEDED))
    (asserts! (is-some (var-get authority-contract)) (err ERR-AUTHORITY-NOT-VERIFIED))
    (var-set max-logs-per-program new-max)
    (ok true)))

(define-public (register-program (program-id uint) (organizer principal))
  (begin
    (asserts! (is-some (var-get authority-contract)) (err ERR-AUTHORITY-NOT-VERIFIED))
    (asserts! (is-none (map-get? programs program-id)) (err ERR-INVALID-PROGRAM))
    (map-set programs program-id { status: true, organizer: organizer })
    (map-set logs-by-program program-id { log-count: u0 })
    (ok true)))

(define-public (log-activity
  (program-id uint)
  (activity-hash (buff 32))
  (description (string-utf8 200))
  (metadata (string-utf8 100))
  (log-type (string-utf8 50)))
  (let
    (
      (log-id (var-get next-log-id))
      (program-logs (unwrap! (map-get? logs-by-program program-id) (err ERR-INVALID-PROGRAM)))
      (current-count (get log-count program-logs))
      (authority (unwrap! (var-get authority-contract) (err ERR-AUTHORITY-NOT-VERIFIED)))
    )
    (try! (validate-program program-id))
    (try! (validate-activity-hash activity-hash))
    (try! (validate-description description))
    (try! (validate-timestamp block-height))
    (try! (validate-participant tx-sender))
    (try! (validate-metadata metadata))
    (try! (validate-log-type log-type))
    (asserts! (< current-count (var-get max-logs-per-program)) (err ERR-LOG-LIMIT-EXCEEDED))
    (try! (stx-transfer? (var-get log-fee) tx-sender authority))
    (map-set activity-logs log-id
      {
        program-id: program-id,
        activity-hash: activity-hash,
        description: description,
        participant: tx-sender,
        timestamp: block-height,
        metadata: metadata,
        log-type: log-type
      })
    (map-set logs-by-program program-id { log-count: (+ current-count u1) })
    (var-set next-log-id (+ log-id u1))
    (print { event: "activity-logged", log-id: log-id, program-id: program-id })
    (ok log-id)))

(define-public (deactivate-program (program-id uint))
  (let ((program (unwrap! (map-get? programs program-id) (err ERR-INVALID-PROGRAM))))
    (asserts! (is-eq (get organizer program) tx-sender) (err ERR-NOT-AUTHORIZED))
    (map-set programs program-id { status: false, organizer: (get organizer program) })
    (ok true)))