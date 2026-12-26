package com.healthcheck.mapper;

import com.healthcheck.domain.ReportTip;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Select;

import java.util.List;

@Mapper
public interface ReportTipMapper {

    @Select("SELECT * FROM report_tips WHERE approved = 1 ORDER BY code")
    List<ReportTip> findApproved();

    @Select("SELECT * FROM report_tips WHERE code = #{code}")
    ReportTip findByCode(String code);

    @Select("SELECT * FROM report_tips ORDER BY code")
    List<ReportTip> findAll();
}
