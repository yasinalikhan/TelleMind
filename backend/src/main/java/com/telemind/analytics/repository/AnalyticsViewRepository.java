package com.telemind.analytics.repository;

import com.telemind.analytics.model.AnalyticsView;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface AnalyticsViewRepository extends JpaRepository<AnalyticsView, Long> {
    List<AnalyticsView> findByTenantIdOrderByUpdatedAtDesc(String tenantId);
    List<AnalyticsView> findByTenantIdAndStatusOrderByUpdatedAtDesc(String tenantId, String status);
    Optional<AnalyticsView> findByIdAndTenantId(Long id, String tenantId);
}
