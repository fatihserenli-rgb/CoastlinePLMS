package com.coastline.plms.application.loan;

import java.math.BigDecimal;
import java.util.UUID;

import com.coastline.plms.application.sync.CommandHandler;
import com.coastline.plms.domain.catalog.Condition;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import tools.jackson.databind.ObjectMapper;

/**
 * The commands of UC-7 Lend Copy, UC-8 Return Copy and UC-10 Renew Loan (sent by the devices through the sync
 * interface). The devices also send the dates they computed themselves (to show the loan at once, also offline); the
 * server ignores them and computes the dates with its own clock and the policy (FR-27), the fines (FR-41) and the
 * holds (FR-31) with its own data.
 */
@Configuration
public class LoanCommands {

    /**
     * {@code copyVersion}: the version of the copy the device knew when it lent it (FR-81: a copy lent on another
     * device after that is a conflict). {@code replaceLoanId}: "keep this device's loan" – the loan of the other
     * device that is cancelled.
     */
    public record LendCopy(UUID id, UUID copyId, UUID patronId, Long copyVersion, UUID replaceLoanId) {
    }

    /**
     * {@code fine}: the fine the device expects (late fine computed on the device, or the replacement fine entered
     * by the librarian for a lost copy, FR-45). The server uses its id and – for a lost copy – its amount, and
     * computes a late fine itself (FR-41).
     */
    public record ReturnCopy(UUID id, boolean lost, Condition condition, FineInfo fine) {
    }

    public record FineInfo(UUID id, BigDecimal amount) {
    }

    public record RenewLoan(UUID id) {
    }

    @Bean
    CommandHandler lendCopyHandler(LendCopyControl lending, ObjectMapper json) {
        return CommandHandler.of("LendCopy", (ctx, payload) -> {
            LendCopy c = json.treeToValue(payload, LendCopy.class);
            lending.lend(ctx, require(c.id()), require(c.copyId()), require(c.patronId()), c.copyVersion(),
                    c.replaceLoanId());
        });
    }

    @Bean
    CommandHandler returnCopyHandler(ReturnCopyControl returns, ObjectMapper json) {
        return CommandHandler.of("ReturnCopy", (ctx, payload) -> {
            ReturnCopy c = json.treeToValue(payload, ReturnCopy.class);
            returns.returnCopy(ctx, require(c.id()), c.lost(), c.condition(),
                    c.fine() == null ? null : c.fine().id(), c.fine() == null ? null : c.fine().amount());
        });
    }

    @Bean
    CommandHandler renewLoanHandler(RenewLoanControl renewals, ObjectMapper json) {
        return CommandHandler.of("RenewLoan",
                (ctx, payload) -> renewals.renew(ctx, require(json.treeToValue(payload, RenewLoan.class).id())));
    }

    private static UUID require(UUID id) {
        if (id == null) {
            throw new IllegalArgumentException("id missing");
        }
        return id;
    }
}
