import java.util.*;

class Quota {
    int per, overall, seconds, period, all;
    Map<String, Integer> limits = new HashMap<>();
    Map<String, Integer> used = new HashMap<>();

    public Quota(int perCustomer, int overall, int seconds) {
        per = perCustomer;
        this.overall = overall;
        this.seconds = seconds;
    }

    public void setLimit(String customer, int limit) {
        limits.put(customer, limit);
    }

    public boolean allow(String customer, int second) {
        if (left(customer, second) <= 0) return false;
        used.merge(customer, 1, Integer::sum);
        all++;
        return true;
    }

    public int left(String customer, int second) {
        if (second / seconds != period) {
            period = second / seconds;
            used.clear();
            all = 0;
        }
        int own = limits.getOrDefault(customer, per) - used.getOrDefault(customer, 0);
        return Math.min(own, overall - all);
    }
}
