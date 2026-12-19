package com.coastline.plms.infrastructure.config;

import java.time.Clock;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;

@Configuration
@EnableScheduling
public class CoreConfig {

    /**
     * The clock used by all business rules. Tests replace it to simulate the passing of time
     * (e.g. login blocking, link expiry, and later due dates and fines).
     */
    @Bean
    Clock clock() {
        return Clock.systemUTC();
    }

    /**
     * NFR-4: the messages of the input checks are in English, also on a computer with a Turkish locale (step 16: the
     * server answered "boyut '0' ile '500' arasında olmalı").
     */
    @Bean
    org.springframework.validation.beanvalidation.LocalValidatorFactoryBean defaultValidator() {
        var factory = new org.springframework.validation.beanvalidation.LocalValidatorFactoryBean();
        var english = new org.hibernate.validator.messageinterpolation.ResourceBundleMessageInterpolator();
        factory.setMessageInterpolator(new jakarta.validation.MessageInterpolator() {
            @Override
            public String interpolate(String template, Context context) {
                return english.interpolate(template, context, java.util.Locale.ENGLISH);
            }

            @Override
            public String interpolate(String template, Context context, java.util.Locale locale) {
                return english.interpolate(template, context, java.util.Locale.ENGLISH);
            }
        });
        return factory;
    }

    /** Passwords are stored only as salted BCrypt hashes (NFR-27). */
    @Bean
    PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder();
    }
}
