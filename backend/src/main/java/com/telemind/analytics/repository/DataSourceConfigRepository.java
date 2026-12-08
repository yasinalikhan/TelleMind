package com.telemind.analytics.repository;

import com.telemind.analytics.model.DataSourceConfig;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface DataSourceConfigRepository extends JpaRepository<DataSourceConfig, Long> {
    List<DataSourceConfig> findByTenantId(String tenantId);
    Optional<DataSourceConfig> findByIdAndTenantId(Long id, String tenantId);
    Optional<DataSourceConfig> findByTenantIdAndIsDefaultTrue(String tenantId);
}
