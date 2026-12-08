package com.telemind.analytics.repository;

import com.telemind.analytics.model.SavedQuery;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface SavedQueryRepository extends JpaRepository<SavedQuery, Long> {
    List<SavedQuery> findByTenantIdOrderByUpdatedAtDesc(String tenantId);
    Optional<SavedQuery> findByIdAndTenantId(Long id, String tenantId);

    @Query("SELECT q FROM SavedQuery q WHERE q.tenantId = :tenantId " +
            "AND (q.createdBy IS NULL OR q.createdBy = :username OR q.shared = true) " +
            "ORDER BY q.updatedAt DESC")
    List<SavedQuery> findAccessibleForUser(@Param("tenantId") String tenantId, @Param("username") String username);
}
