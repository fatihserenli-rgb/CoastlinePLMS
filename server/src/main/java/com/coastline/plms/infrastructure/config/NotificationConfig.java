package com.coastline.plms.infrastructure.config;

import java.util.concurrent.Executor;

import com.coastline.plms.application.sync.SyncControl;
import com.coastline.plms.infrastructure.persistence.LibraryRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.scheduling.concurrent.ThreadPoolTaskExecutor;
import org.springframework.stereotype.Component;

/**
 * Notifications (step 9): the thread pool on which the observers send pushes and e-mails, and the hourly check of
 * every library (FR-49, UC-16 step 1: also while no device is open).
 */
@Configuration
public class NotificationConfig {

    /** Observers run outside the request; in tests ({@code plms.notifications.synchronous}) at once. */
    @Bean("notificationExecutor")
    Executor notificationExecutor(@Value("${plms.notifications.synchronous:false}") boolean synchronous) {
        if (synchronous) {
            return Runnable::run;
        }
        ThreadPoolTaskExecutor pool = new ThreadPoolTaskExecutor();
        pool.setCorePoolSize(2);
        pool.setMaxPoolSize(4);
        pool.setQueueCapacity(1000);
        pool.setThreadNamePrefix("notify-");
        pool.initialize();
        return pool;
    }

    /** NFR-7: every hour, a daily backup of each library whose last automatic backup is a day old (step 14). */
    @Component
    @ConditionalOnProperty(name = "plms.checks.scheduled", havingValue = "true", matchIfMissing = true)
    public static class DailyBackups {

        private static final Logger log = LoggerFactory.getLogger(DailyBackups.class);

        private final com.coastline.plms.application.data.BackupControl backups;

        public DailyBackups(com.coastline.plms.application.data.BackupControl backups) {
            this.backups = backups;
        }

        @Scheduled(initialDelayString = "${plms.backups.initial-delay:PT2M}", fixedDelayString = "${plms.checks.interval:PT1H}")
        public void run() {
            int made = backups.dailyBackups();
            if (made > 0) {
                log.info("Daily backup of {} libraries done", made);
            }
        }
    }

    /** FR-49: the checks of {@code SyncControl.runChecks} for every library, every hour. */
    @Component
    @ConditionalOnProperty(name = "plms.checks.scheduled", havingValue = "true", matchIfMissing = true)
    public static class HourlyChecks {

        private static final Logger log = LoggerFactory.getLogger(HourlyChecks.class);

        private final LibraryRepository libraries;
        private final SyncControl sync;

        public HourlyChecks(LibraryRepository libraries, SyncControl sync) {
            this.libraries = libraries;
            this.sync = sync;
        }

        @Scheduled(initialDelayString = "${plms.checks.initial-delay:PT1M}", fixedDelayString = "${plms.checks.interval:PT1H}")
        public void run() {
            int n = 0;
            for (var id : libraries.allIds()) {
                sync.runChecks(id);
                n++;
            }
            log.info("Hourly check of {} libraries done", n);
        }
    }
}
