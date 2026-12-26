package com.healthcheck.mapper;

import com.healthcheck.domain.ImportPreview;
import org.apache.ibatis.annotations.*;

@Mapper
public interface ImportPreviewMapper {

    @Select("SELECT * FROM import_previews WHERE preview_no = #{previewNo}")
    ImportPreview findByPreviewNo(String previewNo);

    @Select("SELECT * FROM import_previews WHERE preview_no = #{previewNo} FOR UPDATE")
    ImportPreview findByPreviewNoForUpdate(String previewNo);

    @Insert("INSERT INTO import_previews(preview_no, batch_id, teacher_id, filename, file_digest, status, " +
            "parsed_rows, error_count, errors, expires_at) VALUES(#{previewNo}, #{batchId}, #{teacherId}, #{filename}, " +
            "#{fileDigest}, #{status}, #{parsedRows}, #{errorCount}, #{errors}, #{expiresAt})")
    @Options(useGeneratedKeys = true, keyProperty = "id")
    int insert(ImportPreview preview);

    @Update("UPDATE import_previews SET status = 'COMMITTED', result_json = #{resultJson}, committed_at = NOW(3) " +
            "WHERE id = #{id} AND status = 'READY'")
    int markCommitted(@Param("id") Long id, @Param("resultJson") String resultJson);

    @Update("UPDATE import_previews SET status = 'EXPIRED' WHERE preview_no = #{previewNo} AND status IN ('READY', 'INVALID')")
    int markExpired(String previewNo);
}
