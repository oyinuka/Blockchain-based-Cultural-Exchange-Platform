 
import { describe, it, expect, beforeEach } from "vitest";
import { Cl } from "@stacks/transactions";

const ERR_NOT_AUTHORIZED = 100;
const ERR_INVALID_PROGRAM = 101;
const ERR_INVALID_ACTIVITY = 102;
const ERR_INVALID_HASH = 103;
const ERR_PROGRAM_INACTIVE = 105;
const ERR_INVALID_TIMESTAMP = 106;
const ERR_AUTHORITY_NOT_VERIFIED = 107;
const ERR_INVALID_PARTICIPANT = 108;
const ERR_LOG_LIMIT_EXCEEDED = 109;
const ERR_INVALID_METADATA = 110;

interface ActivityLog {
  programId: bigint;
  activityHash: Buffer;
  description: string;
  participant: string;
  timestamp: bigint;
  metadata: string;
  logType: string;
}

interface Program {
  status: boolean;
  organizer: string;
}

interface ProgramLogs {
  logCount: bigint;
}

interface Result<T> {
  ok: boolean;
  value: T;
}

class ActivityLoggerMock {
  state: {
    nextLogId: bigint;
    maxLogsPerProgram: bigint;
    authorityContract: string | null;
    logFee: bigint;
    programs: Map<bigint, Program>;
    activityLogs: Map<bigint, ActivityLog>;
    logsByProgram: Map<bigint, ProgramLogs>;
  } = {
    nextLogId: 0n,
    maxLogsPerProgram: 1000n,
    authorityContract: null,
    logFee: 500n,
    programs: new Map(),
    activityLogs: new Map(),
    logsByProgram: new Map(),
  };
  blockHeight: bigint = 0n;
  caller: string = "ST1TEST";
  stxTransfers: Array<{ amount: bigint; from: string; to: string | null }> = [];

  reset() {
    this.state = {
      nextLogId: 0n,
      maxLogsPerProgram: 1000n,
      authorityContract: null,
      logFee: 500n,
      programs: new Map(),
      activityLogs: new Map(),
      logsByProgram: new Map(),
    };
    this.blockHeight = 0n;
    this.caller = "ST1TEST";
    this.stxTransfers = [];
  }

  setAuthorityContract(contractPrincipal: string): Result<boolean> {
    if (contractPrincipal === "SP000000000000000000002Q6VF78") return { ok: false, value: false };
    if (this.state.authorityContract !== null) return { ok: false, value: false };
    this.state.authorityContract = contractPrincipal;
    return { ok: true, value: true };
  }

  setLogFee(newFee: bigint): Result<boolean> {
    if (!this.state.authorityContract) return { ok: false, value: false };
    this.state.logFee = newFee;
    return { ok: true, value: true };
  }

  setMaxLogs(newMax: bigint): Result<boolean> {
    if (newMax <= 0n) return { ok: false, value: false };
    if (!this.state.authorityContract) return { ok: false, value: false };
    this.state.maxLogsPerProgram = newMax;
    return { ok: true, value: true };
  }

  registerProgram(programId: bigint, organizer: string): Result<boolean> {
    if (!this.state.authorityContract) return { ok: false, value: false };
    if (this.state.programs.has(programId)) return { ok: false, value: false };
    this.state.programs.set(programId, { status: true, organizer });
    this.state.logsByProgram.set(programId, { logCount: 0n });
    return { ok: true, value: true };
  }

  logActivity(
    programId: bigint,
    activityHash: Buffer,
    description: string,
    metadata: string,
    logType: string
  ): Result<bigint> {
    if (!this.state.programs.has(programId)) return { ok: false, value: ERR_INVALID_PROGRAM };
    if (!this.state.programs.get(programId)!.status) return { ok: false, value: ERR_PROGRAM_INACTIVE };
    if (activityHash.length === 0) return { ok: false, value: ERR_INVALID_HASH };
    if (description.length === 0 || description.length > 200) return { ok: false, value: ERR_INVALID_ACTIVITY };
    if (this.caller === "SP000000000000000000002Q6VF78") return { ok: false, value: ERR_INVALID_PARTICIPANT };
    if (metadata.length > 100) return { ok: false, value: ERR_INVALID_METADATA };
    if (!["workshop", "event", "travel", "milestone"].includes(logType)) return { ok: false, value: ERR_INVALID_ACTIVITY };
    if (!this.state.authorityContract) return { ok: false, value: ERR_AUTHORITY_NOT_VERIFIED };
    const programLogs = this.state.logsByProgram.get(programId)!;
    if (programLogs.logCount >= this.state.maxLogsPerProgram) return { ok: false, value: ERR_LOG_LIMIT_EXCEEDED };
    this.stxTransfers.push({ amount: this.state.logFee, from: this.caller, to: this.state.authorityContract });
    const logId = this.state.nextLogId;
    this.state.activityLogs.set(logId, {
      programId,
      activityHash,
      description,
      participant: this.caller,
      timestamp: this.blockHeight,
      metadata,
      logType,
    });
    this.state.logsByProgram.set(programId, { logCount: programLogs.logCount + 1n });
    this.state.nextLogId++;
    return { ok: true, value: logId };
  }

  getLog(logId: bigint): ActivityLog | null {
    return this.state.activityLogs.get(logId) || null;
  }

  getLogCount(programId: bigint): Result<bigint> {
    return { ok: true, value: this.state.logsByProgram.get(programId)?.logCount || 0n };
  }

  deactivateProgram(programId: bigint): Result<boolean> {
    const program = this.state.programs.get(programId);
    if (!program) return { ok: false, value: false };
    if (program.organizer !== this.caller) return { ok: false, value: false };
    this.state.programs.set(programId, { status: false, organizer: program.organizer });
    return { ok: true, value: true };
  }
}

describe("ActivityLogger", () => {
    let contract: ActivityLoggerMock;

    beforeEach(() => {
        contract = new ActivityLoggerMock();
        contract.reset();
    });

    it("sets authority contract successfully", () => {
        const result = contract.setAuthorityContract("ST2TEST");
        expect(result.ok).toBe(true);
        expect(result.value).toBe(true);
        expect(contract.state.authorityContract).toBe("ST2TEST");
    });

    it("rejects invalid authority contract", () => {
        const result = contract.setAuthorityContract("SP000000000000000000002Q6VF78");
        expect(result.ok).toBe(false);
        expect(result.value).toBe(false);
    });

    it("registers program successfully", () => {
        contract.setAuthorityContract("ST2TEST");
        const result = contract.registerProgram(1n, "ST1TEST");
        expect(result.ok).toBe(true);
        expect(result.value).toBe(true);
        expect(contract.state.programs.get(1n)).toEqual({ status: true, organizer: "ST1TEST" });
    });

    it("logs activity successfully", () => {
        contract.setAuthorityContract("ST2TEST");
        contract.registerProgram(1n, "ST1TEST");
        const hash = Buffer.from("a".repeat(32));
        const result = contract.logActivity(1n, hash, "Workshop on art", "Location: Tokyo", "workshop");
        expect(result.ok).toBe(true);
        expect(result.value).toBe(0n);
        const log = contract.getLog(0n);
        expect(log).toEqual({
            programId: 1n,
            activityHash: hash,
            description: "Workshop on art",
            participant: "ST1TEST",
            timestamp: 0n,
            metadata: "Location: Tokyo",
            logType: "workshop",
        });
        expect(contract.stxTransfers).toEqual([{ amount: 500n, from: "ST1TEST", to: "ST2TEST" }]);
    });

    it("rejects log for inactive program", () => {
        contract.setAuthorityContract("ST2TEST");
        contract.registerProgram(1n, "ST1TEST");
        contract.deactivateProgram(1n);
        const hash = Buffer.from("a".repeat(32));
        const result = contract.logActivity(1n, hash, "Workshop on art", "Location: Tokyo", "workshop");
        expect(result.ok).toBe(false);
        expect(result.value).toBe(ERR_PROGRAM_INACTIVE);
    });

    it("rejects log with invalid hash", () => {
        contract.setAuthorityContract("ST2TEST");
        contract.registerProgram(1n, "ST1TEST");
        const hash = Buffer.from("");
        const result = contract.logActivity(1n, hash, "Workshop on art", "Location: Tokyo", "workshop");
        expect(result.ok).toBe(false);
        expect(result.value).toBe(ERR_INVALID_HASH);
    });

    it("rejects log with invalid description", () => {
        contract.setAuthorityContract("ST2TEST");
        contract.registerProgram(1n, "ST1TEST");
        const hash = Buffer.from("a".repeat(32));
        const result = contract.logActivity(1n, hash, "", "Location: Tokyo", "workshop");
        expect(result.ok).toBe(false);
        expect(result.value).toBe(ERR_INVALID_ACTIVITY);
    });

    it("rejects log with invalid participant", () => {
        contract.setAuthorityContract("ST2TEST");
        contract.registerProgram(1n, "ST1TEST");
        contract.caller = "SP000000000000000000002Q6VF78";
        const hash = Buffer.from("a".repeat(32));
        const result = contract.logActivity(1n, hash, "Workshop on art", "Location: Tokyo", "workshop");
        expect(result.ok).toBe(false);
        expect(result.value).toBe(ERR_INVALID_PARTICIPANT);
    });

    it("rejects log when limit exceeded", () => {
        contract.setAuthorityContract("ST2TEST");
        contract.registerProgram(1n, "ST1TEST");
        contract.state.maxLogsPerProgram = 1n;
        const hash = Buffer.from("a".repeat(32));
        contract.logActivity(1n, hash, "Workshop on art", "Location: Tokyo", "workshop");
        const result = contract.logActivity(1n, hash, "Second event", "Location: Osaka", "event");
        expect(result.ok).toBe(false);
        expect(result.value).toBe(ERR_LOG_LIMIT_EXCEEDED);
    });

    it("sets log fee successfully", () => {
        contract.setAuthorityContract("ST2TEST");
        const result = contract.setLogFee(1000n);
        expect(result.ok).toBe(true);
        expect(result.value).toBe(true);
        expect(contract.state.logFee).toBe(1000n);
    });

    it("gets log count correctly", () => {
        contract.setAuthorityContract("ST2TEST");
        contract.registerProgram(1n, "ST1TEST");
        const hash = Buffer.from("a".repeat(32));
        contract.logActivity(1n, hash, "Workshop on art", "Location: Tokyo", "workshop");
        const result = contract.getLogCount(1n);
        expect(result.ok).toBe(true);
        expect(result.value).toBe(1n);
    });

    it("deactivates program successfully", () => {
        contract.setAuthorityContract("ST2TEST");
        contract.registerProgram(1n, "ST1TEST");
        const result = contract.deactivateProgram(1n);
        expect(result.ok).toBe(true);
        expect(result.value).toBe(true);
        expect(contract.state.programs.get(1n)).toEqual({ status: false, organizer: "ST1TEST" });
    });

    it("rejects deactivate by non-organizer", () => {
        contract.setAuthorityContract("ST2TEST");
        contract.registerProgram(1n, "ST1TEST");
        contract.caller = "ST3FAKE";
        const result = contract.deactivateProgram(1n);
        expect(result.ok).toBe(false);
        expect(result.value).toBe(false);
    });
});