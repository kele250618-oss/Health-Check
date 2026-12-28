import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;

/** Read-only row-count probe for A17 automation evidence. Reads DB_URL/DB_USER/DB_PASSWORD from the environment. */
public class DbCounts {
    public static void main(String[] args) throws Exception {
        String url = System.getenv("DB_URL");
        String user = System.getenv("DB_USER");
        String password = System.getenv("DB_PASSWORD");
        if (url == null || user == null || password == null) {
            throw new IllegalStateException("DB_URL/DB_USER/DB_PASSWORD are required");
        }
        String[] tables = {
            "users", "classes", "members", "batches", "tests", "results", "reports",
            "exemptions", "score_appeals", "notifications", "notification_preferences", "audit_logs"
        };
        try (Connection connection = DriverManager.getConnection(url, user, password);
             Statement statement = connection.createStatement()) {
            System.out.println("db=" + connection.getCatalog());
            for (String table : tables) {
                try (ResultSet rs = statement.executeQuery("SELECT COUNT(*) FROM " + table)) {
                    rs.next();
                    System.out.println(table + "=" + rs.getLong(1));
                } catch (SQLException e) {
                    System.out.println(table + "=ERR:" + e.getSQLState());
                }
            }
            try (ResultSet rs = statement.executeQuery(
                    "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = DATABASE()")) {
                rs.next();
                System.out.println("table_count=" + rs.getLong(1));
            }
        }
    }
}
