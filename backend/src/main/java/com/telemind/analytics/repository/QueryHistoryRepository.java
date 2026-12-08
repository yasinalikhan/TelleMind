package com.telemind.analytics.repository;

import com.telemind.analytics.model.QueryHistory;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface QueryHistoryRepository extends JpaRepository<QueryHistory, Long> {
    List<QueryHistory> findTop200ByTenantIdOrderByExecutedAtDesc(String tenantId);
    List<QueryHistory> findTop100ByTenantIdAndConnectionIdOrderByExecutedAtDesc(String tenantId, Long connectionId);
    Optional<QueryHistory> findByIdAndTenantId(Long id, String tenantId);
    void deleteByTenantId(String tenantId);
}
