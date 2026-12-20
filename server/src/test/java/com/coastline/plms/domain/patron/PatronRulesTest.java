package com.coastline.plms.domain.patron;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

import com.coastline.plms.domain.DomainException;
import com.coastline.plms.domain.ErrorCode;
import org.junit.jupiter.api.Test;

class PatronRulesTest {

    @Test
    void aPatronNeedsANameAndOneContactDetail() { // FR-4, UC-2 3a
        assertThat(PatronRules.clean(new PatronData(" Mehmet Kaya ", " Mehmet@Example.com ", null)))
                .isEqualTo(new PatronData("Mehmet Kaya", "mehmet@example.com", null));
        assertThat(PatronRules.clean(new PatronData("Zeynep", null, "+90 532 123 45 67")).phone())
                .isEqualTo("+90 532 123 45 67");
        assertThatThrownBy(() -> PatronRules.clean(new PatronData(" ", "a@b.co", null)))
                .hasMessage("The name is missing.");
        assertThatThrownBy(() -> PatronRules.clean(new PatronData("Elif", " ", null)))
                .hasMessage("Enter an e-mail address or a phone number (at least one).");
        assertThatThrownBy(() -> PatronRules.clean(new PatronData("Elif", "elif@", null)))
                .hasMessage("\"elif@\" is not a valid e-mail address.");
        assertThatThrownBy(() -> PatronRules.clean(new PatronData("Elif", null, "12-34")))
                .hasMessage("\"12-34\" is not a valid phone number.");
        assertThatThrownBy(() -> PatronRules.clean(new PatronData("Elif", null, "0532 abc 45 67")))
                .hasMessageContaining("not a valid phone number");
    }

    @Test
    void openLoansAndFinesPreventDeactivationAndAreListed() { // FR-7, UC-2 5a
        Patron mehmet = new Patron(UUID.randomUUID(), UUID.randomUUID(), new PatronData("Mehmet", "m@x.tr", null),
                PatronStatus.ACTIVE, LocalDate.of(2026, 11, 1), Instant.EPOCH, Instant.EPOCH, 1);
        PatronRules.checkCanDeactivate(mehmet, OpenObligations.NONE);
        OpenObligations open = new OpenObligations(List.of("Dune (copy 1), due 15.11.2026"),
                List.of("Late return of Dune: 6,00 TL"));
        assertThatThrownBy(() -> PatronRules.checkCanDeactivate(mehmet, open))
                .isInstanceOf(DomainException.class)
                .hasMessage("Mehmet cannot be deactivated: 1 active loan and 1 unpaid fine.")
                .satisfies(e -> {
                    DomainException d = (DomainException) e;
                    assertThat(d.code()).isEqualTo(ErrorCode.NOT_ALLOWED);
                    assertThat(d.details().get("loans")).isEqualTo(open.loans());
                    assertThat(d.details().get("fines")).isEqualTo(open.fines());
                });
    }
}
