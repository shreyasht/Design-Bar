import java.util.*;

class FairPrice {
    private final PriorityQueue<Integer> cheaper = new PriorityQueue<>(Comparator.reverseOrder());
    private final PriorityQueue<Integer> dearer = new PriorityQueue<>();

    public FairPrice() {}

    public void sold(int price) {
        cheaper.add(price);
        dearer.add(cheaper.poll());
        if (dearer.size() > cheaper.size()) cheaper.add(dearer.poll());
    }

    public double fair() {
        return cheaper.size() > dearer.size() ? cheaper.peek() : ((double) cheaper.peek() + dearer.peek()) / 2;
    }
}
